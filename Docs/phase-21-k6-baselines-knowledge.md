# Phase 21 Knowledge — k6 Concepts, Percentiles, Saturation, Honest Baselines

> **Purpose:** the background knowledge Phase 21 assumes. The *build instructions and UI test* live in [`phase-21-k6-baselines.md`](phase-21-k6-baselines.md); this file teaches the concepts behind them — k6 virtual users and scenarios, ramps/thresholds/checks, latency percentiles vs averages, saturation and bottlenecks, the fix-one-bottleneck loop, and honest measured baselines.
>
> Prerequisites: previous phase knowledge in [`phase-20-observability-knowledge.md`](phase-20-observability-knowledge.md) (RED, histograms, dashboards to read results on). Read in order.

---

## 1. Load testing vocabulary — VUs, scenarios, iterations

**Load testing** means generating synthetic traffic to *measure* behavior at a stated load, before claiming anything about performance. k6 is the tool; its vocabulary:

| Term | Meaning | PurchaseFlow example |
|---|---|---|
| **Virtual user (VU)** | One simulated independent user executing a script repeatedly | 50 VUs = 50 concurrent Saras/Ali issuing commands |
| **Iteration** | One full execution of the script by one VU | Login → `show_inbox` → approve one step |
| **Scenario** | A named load shape: which VUs, doing what, for how long | “submit burst across orgs” (guide §3) |
| **Ramp** | Gradually raising VU count (ramp-up → steady → ramp-down) vs instant jump | 0→100 VUs over 2 min exposes breaking point gentler than a cliff |
| **Check** | In-script assertion per iteration (`status is 200`, body schema sane) | A 200-with-wrong-org-data still fails the check |
| **Threshold** | Pass/fail rule on aggregated metrics (e.g. `p(95) < 500ms`) | Run “fails” visibly when the tail blows past budget |

A minimal k6 skeleton shows the shape — one scenario, one check, thresholds carrying the pass/fail verdict:

```js
export const options = {
  scenarios: { inbox: { executor: 'ramping-vus', startVUs: 0,
    stages: [{ duration: '2m', target: 50 }] } },
  thresholds: { http_req_duration: ['p(95)<500'] },
};
export function setup() { /* login per org, return tokens */ }
export default function (data) {
  const res = http.post(`${BASE}/api/chat`, command('show_inbox'), { headers: auth(data) });
  check(res, { 'status 200': r => r.status === 200 });
}
```

## 2. The four scenarios — one per hot path

Each scenario from the guide targets exactly one hot path, across multiple organizations (realistic tenancy, plan §5 — never one demo org only):

| Scenario | Traffic shape | What it stresses |
|---|---|---|
| Chat read commands (rule path) | Steady VUs issuing `show_org_chart`/`show_inbox` | ChatRouter + normalization + read queries; *no LLM* expected (Phase 20 counter stays flat) |
| Submit burst across orgs | Spike of request submissions in Org1 **and** Org2 | Write TXs, outbox inserts, workflow pinning under concurrency |
| Inbox polling | Many VUs repeatedly listing pending steps | StepInstance eligibility resolution (§Phase-6), notification reads |
| Graph fetch | Repeated workflow-version/graph reads | JSONB graph loading/rendering payloads (Phase 9/11 path) |

Per-scenario baselines with notes (guide §1.2 table) are the deliverable shape: load shape + environment + percentiles, reproducible by re-running the script.

## 3. Percentiles vs averages — p50 / p95 / p99

Latency is a distribution, not a number. **Percentiles** describe it honestly: sort all observed latencies; `p50` = median (half faster), `p95` = 95% faster (5% slower), `p99` = 99% faster (1% slowest). The guide's comprehension Q1 is the lesson: **averages bury the tail users actually feel**.

Worked example — 100 chat commands, average 90 ms:

| Statistic | Value | Reading |
|---|---|---|
| Average | 90 ms | Looks great; hides everything below |
| p50 | 60 ms | Typical command is fast |
| p95 | 420 ms | 1 in 20 commands takes nearly half a second |
| p99 | 1 800 ms | 1 in 100 stalls ~2 s — the one users remember and retry (making it worse) |

Prometheus histograms (Phase 20 §5) report these same percentiles server-side; k6 thresholds (§1) assert them client-side. Report all three, always with the scenario that produced them.

## 4. Saturation and bottlenecks — finding the binding constraint

**Saturation** = a resource approaching 100% use (CPU, Postgres connections, Kafka lag, thread pools). The **bottleneck** (binding constraint) is the *one* resource that saturates first and caps the whole system's throughput. Symptoms differ by which resource:

| Saturating resource | Visible symptom (Phase 20 dashboards) |
|---|---|
| CPU (core) | p95 climbs while error rate stays low; RED duration inflates uniformly |
| Postgres connections / locks | Latency spikes aligned with concurrent writes (submit burst) |
| Kafka consumer lag | Notification lag gauge grows; bell freshness decays (Phase 18 §7) |
| Inventory service (sync call) | Stock-check spans dominate traces; Phase 19 timeout/override engages |

Reading the dashboards *during* the run (guide §4: “Grafana shape matches load profile”) is how a baseline becomes a diagnosis instead of a greeting-card number.

## 5. The fix-one-bottleneck loop

```mermaid
flowchart LR
  R[Run scenario] --> F[Find binding constraint<br/>on dashboards]
  F --> X[Fix exactly that one thing]
  X --> R2[Re-run same scenario]
  R2 --> D[Document before/after delta]
  D --> F
```

Rules that make the loop teach anything:

1. **One bottleneck per iteration.** Fix two things and the delta attributes to neither (guide pitfalls).
2. **Same scenario, same environment.** Only the fix changes between runs, or the comparison is fiction.
3. **Document constraint → fix → delta.** This log is what Phase 23's HPA target is chosen from (plan §4 Phase 23: “HPA on measured bottleneck”) — folklore replica counts are forbidden by evidence.

## 6. Honest measured baselines — what may enter the README

The project's honesty rule (plan §5, guide §5): README gains **only measured numbers with scenario notes**, exactly as Benchmarks (Phase 7) treat datasets.

- Every published number carries its scenario (VUs, ramp, duration), environment (laptop/VM, compose vs later k3d), and percentiles (§3) — a bare “10k rps!” is marketing, not a baseline.
- **No extrapolation.** “50 VUs held p95 < 500 ms on this machine” does not become “production handles 50 VUs”.
- Numbers are regression detectors: re-running the scenario after later phases (Kubernetes Phase 22, HPA Phase 23) must reproduce-or-explain the delta.

## 7. Post-run isolation assertions — speed never bought with correctness

Tenancy (Phase 2 knowledge §2) is re-proven *after* load, because concurrency is where scoping races live (guide comprehension Q2):

| Assertion | How |
|---|---|
| Record counts sane | Submitted/approved counts match script expectations per org; no phantom rows |
| No cross-org leakage | Query Org1 data as Org2 (API + DB spot-check) → nothing appears |
| Steps neither lost nor duplicated | StepInstance counts per request unchanged by load; unique keys (Phase 16/18) held |

The UI test (§4) is this section performed by eye during the run: UI stays usable mid-load (no white screens — Phase 1 health semantics under stress), counts are sane after, dashboards match the load shape.

### 7.1 Assertions as script output, not memory

Done-when says isolation must be asserted “in the script output” (guide §5) — so the run
should *print* its verdicts, e.g.:

```text
counts: org1 submitted=120 approved=118 | org2 submitted=85 approved=84
isolation: org2-as-org1 query -> 0 leaked records  PASS
steps: lost=0 duplicated=0 (unique-key violations=0)  PASS
thresholds: p95 chat=210ms (<500)  p99 submit=640ms (<1000)  PASS
```

Format is yours; non-negotiables are: per-org counts, the cross-org query result, and the
threshold verdicts — all emitted by the run itself, saved next to the baseline numbers (§6)
so a later re-run (Phases 22–23) can diff against them directly.

## 8. Pitfalls expanded

- **Reporting averages** → the p99 tail (the requests users retry) is invisible. Fix: p50/p95/p99 always (§3).
- **Tuning everything at once** → deltas teach nothing. Fix: one bottleneck per loop (§5).
- **Developer-laptop numbers as guarantees** → unreproducible claims enter the README. Fix: environment + scenario notes on every number (§6).
- **Load without dashboards** → anecdotes, not baselines. Fix: Phase 20 first (guide §7); shape-matching is a UI-test step.
- **Instant-cliff load only** → you learn the breaking point but not saturation behavior. Fix: ramps (§1).
- **Skipping post-run isolation checks** → a scoping race under concurrency ships as a “fast” system. Fix: §7 assertions in script output (done-when).
- **Load-testing only the chat happy path** → submit bursts and stock-checks (the write paths) stay unmeasured. Fix: the four scenarios (§2).

## 9. Glossary

| Term | One-line meaning |
|---|---|
| Load testing | Synthetic traffic generated to measure stated-load behavior |
| Virtual user (VU) | One simulated independent user looping a script |
| Scenario | Named load shape (VUs × actions × duration) per hot path |
| Iteration | One VU's full script execution |
| Ramp | Gradual VU increase/decrease (vs instant cliff) |
| Check | Per-iteration assertion inside the script |
| Threshold | Pass/fail rule on aggregated metrics (e.g. p95 budget) |
| Percentile p50/p95/p99 | Latency below which 50%/95%/99% of observations fall |
| Saturation | A resource nearing 100% use (CPU, connections, lag) |
| Bottleneck | The first saturating resource capping whole-system throughput |
| Fix-one-bottleneck loop | Run → diagnose → single fix → re-run → documented delta |
| Measured baseline | Reproducible number + scenario + environment; README-legal only |
| Post-run isolation assertion | Tenancy/counts re-verified after load, not assumed |

**Next step:** write the four k6 scenarios with thresholds and post-run assertions, run the fix-one-bottleneck loop against the Phase 20 dashboards, and publish only measured numbers per [`phase-21-k6-baselines.md`](phase-21-k6-baselines.md) §3–§5.
