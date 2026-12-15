# Phase 20 Knowledge — Observability Pillars, Prometheus, RED, Routing Economics, Traces, Grafana-as-Code

> **Purpose:** the background knowledge Phase 20 assumes. The *build instructions and UI test* live in [`phase-20-observability.md`](phase-20-observability.md); this file teaches the concepts behind them — the metrics/logs/traces pillars, Prometheus's pull model and label discipline, RED signals, routing-economics counters, OpenTelemetry trace propagation over Kafka headers, and provisioning dashboards from code.
>
> Prerequisites: previous phase knowledge in [`phase-19-inventory-service-knowledge.md`](phase-19-inventory-service-knowledge.md) (extracted services to observe), plus routing telemetry from Phases 7/13. Read in order.

---

## 1. Three pillars, three different questions

**Observability** means being able to answer “what is the system doing right now?” from the system's own signals, without attaching a debugger. Three signal types, none replacing the others:

| Pillar | Tool here | Question it answers | PurchaseFlow example |
|---|---|---|---|
| **Metrics** | Prometheus | How much / how fast / how often? (numbers over time) | Requests per intent, p95 chat latency, Kafka consumer lag |
| **Traces** | OpenTelemetry | Where did *this one* request spend its time? | One `approve` command traced HTTP → core → outbox → Kafka → notification consumer |
| **Logs** | Structured logs | The narrative detail when something breaks | “stock-check timed out after 300 ms, org=…, step=…” |

Metrics tell you *something* is slow; the trace tells you *where*; the log tells you *what it said*. Phase 20 builds metrics + traces + Grafana dashboards; log aggregation platforms are out of scope (guide §2).

## 2. Prometheus model — pull, scrape, exposition, labels

**Prometheus** is a metrics server with a simple model:

- **Pull/scrape**: Prometheus *pulls* metrics from each service's `/metrics` endpoint every few seconds (a **scrape**), instead of services pushing values to it. Pull means a dead service simply stops appearing — absence is itself a signal.
- **Exposition format**: `/metrics` returns plain-text lines, e.g.:

```text
http_requests_total{route="/api/chat",status="200"} 1234
chat_latency_ms_bucket{intent="show_inbox",le="100"} 987
```

- **Labels**: key=value pairs on a metric that slice it into series (`route`, `intent`, `source`). Labels are how one counter becomes a dashboard per intent.
- **Metric types**: a **counter** only goes up (total requests), a **gauge** goes up and down (current lag, in-flight requests), a **histogram** buckets observed values (latencies → percentiles, §5).

### 2.1 The cardinality warning (memorize this)

Every distinct label combination is a separate time series Prometheus stores. Label by **bounded** values: route, intent, routing source, status class. **Never** label by user id, person id, request id, or free text — there are unboundedly many, series explode, memory dies, queries time out. This is the most common Prometheus accident; the guide's pitfalls call it out by name.

## 3. RED signals — the four numbers per route/intent

**RED** is the standard starter dashboard per service operation:

| Signal | Meaning | PurchaseFlow use |
|---|---|---|
| **R**ate | Requests/transactions per second | Chat commands/s, submits/s, approvals/s — from `command_routed` telemetry (plan §2.6) |
| **E**rrors | Failed requests (rate or ratio) | RBAC refusals are *expected* denials (count separately); 5xx and provider failures are errors |
| **D**uration | Latency distribution | Engine latency per intent; provider latency per call (Phase 13) |

Read RED per route/intent via labels (§2): the golden paths from the UI tests (login → add person → request → approvals → issue → notification) each get a RED row, so “dashboards move” in guide §4 step 1 is concrete, not vibes.

## 4. Routing-economics counters — the headline dashboard

PurchaseFlow's founding bet (plan §0/§2): deterministic rules first, LLM only as fallback. **Routing-economics counters** turn that bet into a continuously measured number:

| Counter | Labels | What it proves |
|---|---|---|
| `chat_commands_total` | `source=button\|rule\|llm` | Share of traffic never reaching the LLM |
| `llm_calls_total` / provider latency histogram | `intent` | Cost/latency actually spent |
| `command_denied_total` | `source` | Refusals happen identically on rule and LLM paths (same RBAC gate, plan §2) |

The guide's UI test is the readout: disable LLM fallback via env → this dashboard shows **0 LLM calls while rule commands still succeed**; force a bad provider → provider error spike + trace (§6). The numbers must agree with the Benchmarks panel built in Phases 7/13 — two views of one telemetry stream (plan §2.6 `CommandRouted` events), not two truths.

## 5. Latency histograms, percentiles, and consumer lag

- **Histogram → percentiles.** Latency metrics are histograms ( buckets of observed durations). From them Prometheus computes **percentiles** (p50/p95 — defined fully in Phase 21 knowledge §3): “95% of `show_inbox` commands answered under 120 ms”. Averages are not exposed because they hide the tail users feel.
- **Kafka consumer lag** (a gauge per consumer group): *records produced − records consumed*. Rising lag on the notification consumer = events accumulating faster than processing (or consumer down — Phase 18 backfill §7 made visible). Lag is the metric form of “the backlog exists”.
- **Engine vs provider latency**: separating ChatRouter rule-matching time from LLM provider time shows where the Phase 13 fallback actually costs — the economics dashboard's second axis.

## 6. OpenTelemetry traces + correlation over Kafka headers

A **trace** is one request's journey as a tree of **spans** (timed operations). One **correlation/trace id** identifies the whole tree across processes. **OpenTelemetry (OTel)** is the vendor-neutral standard for emitting them; a collector receives spans from all services.

The hard part is **propagation**: context must survive every hop, including async ones:

```mermaid
flowchart LR
  UI[Chat command] --> CORE[Core HTTP handler<br/>span: chat]
  CORE -->|outbox TX| OB[(Outbox + correlation id)]
  OB -->|relay stamps<br/>traceparent header| K[Kafka]
  K -->|consumer continues<br/>same trace id| NS[Notification consumer<br/>span: notify]
  CORE --> INV[Inventory stock-check<br/>span: stock_check]
```

- HTTP hops propagate via standard headers (e.g. `traceparent`).
- **Kafka headers**: the Phase 17 relay stamps the trace context into the record's headers, so the notification consumer's span joins the *same* trace as the user's chat command. Without this, one user action fragments into untraceable per-service stories (guide comprehension Q2).
- The UI test's payoff: one correlation id traces a command execution across Kafka consumers (§5 done-when), and a forced provider error shows exactly which span failed.

## 7. Grafana provisioning-as-code — dashboards from code only

**Grafana** renders dashboards from Prometheus/OTel data. **Provisioning-as-code** means dashboard definitions (JSON) and datasource wiring live *in the repo* (`infrastructure/`), loaded automatically at startup — never hand-clicked in the UI and lost on rebuild.

- Fresh `docker compose --profile observability up` (a **compose profile**: opt-in stack section, so dev laptops don't pay for Prometheus/Grafana/OTel collector by default) must produce the identical dashboards: API/RED, workflow, routing-economics, Kafka.
- This is Phase 1's clean-clone rule applied to dashboards: if a teammate cannot reproduce it from the repo, it does not exist (guide §5 first checkbox).
- Dashboard JSON is code: review it in diffs, version it, delete it from the UI freely — the repo re-creates it.

## 8. SLO readouts — reading a dashboard like an answer

An **SLO (service-level objective)** is a target on a measured signal: “p95 `show_org_chart` < 300 ms over 7 days”, “error ratio on approvals < 1%”. A **readout** is the discipline of turning a dashboard into a yes/no against such a target:

1. Pick the signal (RED row or counter) and the window.
2. Compare against the objective — a number, not an impression.
3. Note the environment (local laptop numbers are baselines, Phase 21, not promises).

Phase 20 does not set production SLO policy (out of scope, guide §2) — but every dashboard here is built to support readouts: the routing-economics panel *is* the readout for “are rules still carrying the traffic?”. Phase 21 runs load against these same panels (§4: “Grafana shape matches load”), and Phase 23 drills read degradation off them.

### 8.1 A worked readout (the guide's UI test, as yes/no)

| UI-test step | Signal | Readout |
|---|---|---|
| Golden paths run | RED rows for chat/submit/approve move | Rate > 0, errors ≈ 0, durations in the usual band → **yes** |
| LLM fallback disabled via env | `source=llm` counter, provider histogram | Flat at 0 **and** `source=rule` still serving → **yes** (the economics proof, §4) |
| Bad provider forced | Provider error series + one trace | Spike visible, trace pinpoints the failing span (§6) → **yes** |
| Kafka healthy | Consumer-lag gauges | Near 0 after drains; sustained climb = SLO breach in the making → watch |

Notice the pattern: each step names the panel *before* running it. A dashboard you cannot
turn into a pre-registered yes/no is decoration, however pretty.

### 8.2 Local readouts are baselines, not promises

Targets read on a developer laptop (§8) calibrate *change*, not production guarantees:
“p95 rose 120 ms → 400 ms after this diff” is a trustworthy local readout, while
“p95 is 120 ms” as a deployment claim is not (Phase 21 knowledge §6 makes the same
honesty rule for k6 numbers). Record environment beside every readout you keep.

## 9. Pitfalls expanded

- **Hand-built Grafana dashboards** → gone on the next rebuild; done-when unverifiable. Fix: provisioning-as-code only (§7).
- **High-cardinality labels (user/person/request ids)** → series explosion kills Prometheus. Fix: bounded labels only — route, intent, source (§2.1).
- **Metrics without traces (or vice versa)** → you know *that* it is slow but not *where*. Fix: metrics to detect, traces to locate (§1).
- **Trace context dropped at Kafka** → async hops become separate, unjoinable stories. Fix: stamp/propagate headers in the relay and consumers (§6).
- **Counting RBAC denials as errors** → refusal traffic pollutes the error signal. Fix: separate denied counter (plan §2 gate semantics, §4 table).
- **Observability always-on in dev compose** → heavy stack taxes every laptop session. Fix: compose profile (§7).
- **Two truths (dashboard vs Benchmarks panel disagree)** → counters built twice from different sources. Fix: one `CommandRouted` stream (§4).

## 10. Glossary

| Term | One-line meaning |
|---|---|
| Observability | Answering “what is it doing?” from emitted signals (metrics/traces/logs) |
| Metric / counter / gauge / histogram | Numeric series / only-up total / up-down value / bucketed observations |
| Scrape (pull) | Prometheus fetching a service's `/metrics` endpoint periodically |
| Exposition format | Plain-text metric lines a `/metrics` endpoint serves |
| Label | Key=value slice on a metric; every combination is a stored series |
| Cardinality | Number of distinct series; unbounded labels (ids) explode it |
| RED | Rate, Errors, Duration — the per-operation starter signals |
| Routing-economics counters | rule vs LLM vs button counts proving LLM calls avoided |
| Consumer lag | Produced − consumed records; backlog size per Kafka consumer |
| Trace / span | One request's journey / one timed operation inside it |
| Correlation (trace) id | Single id joining spans across processes, incl. Kafka headers |
| Propagation | Carrying trace context across HTTP and Kafka header hops |
| Provisioning-as-code | Dashboards/datasources defined in repo files, loaded at startup |
| Compose profile | Opt-in stack section (observability on only when named) |
| SLO / readout | Target on a signal / comparing the signal to the target as yes/no |

**Next step:** instrument RED + routing counters + lag, propagate traces over Kafka headers, provision Grafana dashboards from code, and run the three-step UI test in [`phase-20-observability.md`](phase-20-observability.md) §3–§5.
