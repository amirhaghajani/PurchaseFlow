# Phase 21 — k6 Load Baselines (Multi-Org, Honest)

> **Goal in one sentence:** Measured load baselines for the hot paths — chat reads, submit bursts, inbox polling, graph fetch — with cross-org isolation asserted after the run, and only those measured numbers entering the README.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 21. Requires Phase 20 done (Dashboards to read results on).
>
> **Knowledge companion:** background concepts for this phase — k6 VUs/scenarios/ramps/thresholds/checks, p50/p95/p99 percentiles, saturation and bottlenecks, fix-one-bottleneck loop, honest baselines, post-run isolation assertions — are taught in [`phase-21-k6-baselines-knowledge.md`](phase-21-k6-baselines-knowledge.md). Read it before writing the k6 scenarios.

---

## 1. Concepts you are learning in this phase

### 1.1 Scenarios and percentiles, not averages

Latency is reported as percentiles (p50/p95/p99): averages hide the tail that users actually feel. Each scenario targets one hot path across orgs, and post-run assertions re-check tenancy isolation — performance must never be bought with correctness.

### 1.2 Fix-one-bottleneck loop

Run → find the binding constraint on dashboards → fix exactly that → re-run. Documented findings (not vibes) become Phase 23's HPA/drill targets.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Per-scenario baselines + notes | Numbers reproducible with context | Bare “10k rps!” claims |
| Post-run isolation assert | Load must not leak records across orgs | Speed proven by breaking tenancy |
| Measured numbers only in README | Same honesty rule as benchmarks (Phase 7) | Invented performance marketing |

---

## 2. Where this phase sits

- **Depends on:** Phase 20 observability, Phases 17–19 (Kafka/services under load), Phase 15 (auth for realistic flows).
- **Unlocks:** Phase 22 capacity inputs (resources/probes), Phase 23 HPA on the measured bottleneck.
- **Out of scope:** production-scale tuning, chaos beyond documented drills (Phase 23), publishing unmeasured numbers.

---

## 3. What you will build

1. **k6 scenarios:** chat read commands (rule path), submit burst across orgs, inbox polling, graph fetch.
2. **Post-run isolation assertions:** record counts/scoping verified — no leaked records after load.
3. **Bottleneck loop documentation:** observed constraint, single fix, re-run delta.
4. **README numbers:** only measured results, each with scenario notes.

---

## 4. UI test (exact script)

1. During a run: UI remains usable (chat still responds; no white screens).
2. Post-run: record counts sane; Grafana shape matches the load profile.
3. Isolation check: querying Org1 data as Org2 returns nothing leaked.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] README gains only measured numbers with scenario notes (dataset-style honesty as Phase 7).
- [ ] Cross-org isolation asserted post-run in the script output.
- [ ] Bottleneck + fix documented with before/after measurements.
- [ ] Close the phase: tick Phase 21 in `README.md`, learning-log paragraph, commit naming Phase 21.

## 6. Comprehension check

<details>
<summary>1. Why percentiles instead of average latency?</summary>

Averages bury the slowest 5% — exactly the requests users remember. p95/p99 expose tail pain a mean would hide.
</details>

<details>
<summary>2. Why assert isolation after load, not just during development?</summary>

Concurrency/races are where scoping bugs appear. The baseline run is the adversarial condition tenants must survive.
</details>

## 7. Common pitfalls

- **Tuning everything at once:** one bottleneck per loop iteration, or deltas teach nothing.
- **Publishing developer-laptop numbers as guarantees:** label environment + scenario with every number.
- **Load without dashboards:** Phase 20 first — unobserved runs produce anecdotes, not baselines.

## 8. Next phase preview — Phase 22

Kubernetes on local k3d: same containers, declarative manifests, golden path via ingress. See [`phase-22-kubernetes-k3d.md`](phase-22-kubernetes-k3d.md).
