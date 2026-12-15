# Phase 20 — Observability: Prometheus, Grafana, OpenTelemetry (Compose Profile)

> **Goal in one sentence:** Every route/intent, routing-economics counter (rule vs LLM), latency, and consumer lag is metered and traced — dashboards provisioned entirely from code in a compose profile.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 20. Requires Phases 17–19 done (Kafka + extracted services to observe).
>
> **Knowledge companion:** background concepts for this phase — observability pillars, Prometheus pull/labels/cardinality, RED signals, routing-economics counters, trace propagation over Kafka headers, Grafana provisioning-as-code, SLO readouts — are taught in [`phase-20-observability-knowledge.md`](phase-20-observability-knowledge.md). Read it before instrumenting services and provisioning dashboards.

---

## 1. Concepts you are learning in this phase

### 1.1 Metrics, traces, logs — three different questions

- **Metrics** (Prometheus): “how much / how fast / how often?” — RED per route/intent, routing-source counters, engine/provider latency, consumer lag.
- **Traces** (OpenTelemetry): “where did *this* request spend time?” — correlation propagates over Kafka headers end-to-end.
- **Logs:** the narrative detail when something breaks. Each answers a different question; none substitutes for the others.

### 1.2 Routing economics as the headline dashboard

Rule-vs-LLM counters are the cost-saving proof promised since Phase 0: the dashboard shows LLM calls dropping to zero when rules suffice, while commands keep succeeding.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Provisioning-as-code (Grafana) | Dashboards reproducible from repo alone | Hand-clicked dashboards lost on rebuild |
| Correlation propagation (Kafka headers) | One trace across outbox → Kafka → consumers | Per-service log archaeology |
| Compose profile | Observability is opt-in locally, standard in staging | Always-on heavy stack on dev laptops |

---

## 2. Where this phase sits

- **Depends on:** Phase 13 routing telemetry/costs, Phase 17 Kafka (lag + headers), Phases 18–19 services.
- **Unlocks:** Phase 21 k6 baselines are read on these dashboards; Phase 23 drills observe degradation live.
- **Out of scope:** alerting/on-call policy, log aggregation platform — metrics/traces/dashboards only.

---

## 3. What you will build

1. **RED metrics** per route/intent; routing-source counters (`rule|llm|button`); engine + provider latency; Kafka consumer lag.
2. **Tracing:** OTel correlation propagated through HTTP → outbox → Kafka headers → consumers.
3. **Grafana provisioning-as-code:** API, workflow, routing-economics, and Kafka dashboards defined in repo.
4. **Compose profile** bringing up Prometheus/Grafana/OTel collector alongside the stack.

---

## 4. UI test (exact script)

1. Run golden paths → dashboards move (routes, intents, routing sources).
2. Disable LLM fallback via env → routing dashboard shows **0 LLM calls** while rule commands still succeed.
3. Force a bad-provider error → spike on provider metrics + a trace showing the failure point.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Dashboards exist from code only (fresh compose profile → identical dashboards).
- [ ] Rule-vs-LLM counters match Benchmarks panel numbers from Phase 7/13.
- [ ] One correlation id traces a command execution across Kafka consumers.
- [ ] Close the phase: tick Phase 20 in `README.md`, learning-log paragraph, commit naming Phase 20.

## 6. Comprehension check

<details>
<summary>1. Why is the routing-economics dashboard the headline?</summary>

It converts the founding bet — deterministic first, LLM last — into a continuously measured number (LLM calls avoided, latency saved), not a slogan.
</details>

<details>
<summary>2. Why propagate trace context in Kafka headers?</summary>

Events cross process boundaries asynchronously; without headers, one user action fragments into untraceable per-service stories.
</details>

## 7. Common pitfalls

- **Hand-built Grafana dashboards:** if it isn't in code, it doesn't exist for done-when.
- **Metrics without labels discipline:** high-cardinality labels (user ids!) explode Prometheus — label by route/intent/source.
- **Observability always-on in dev compose:** keep it behind a profile.

## 8. Next phase preview — Phase 21

k6 load baselines: honest multi-org scenarios, isolation asserted, only measured numbers published. See [`phase-21-k6-baselines.md`](phase-21-k6-baselines.md).
