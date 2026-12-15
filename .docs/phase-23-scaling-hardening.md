# Phase 23 — Scaling Drills + Hardening

> **Goal in one sentence:** The system proves it scales and degrades correctly under scripted load — HPA on the Phase 21 bottleneck, pod-kill drills for each extracted service, non-root/secrets hardening — all repeatable from the runbook alone.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 23. Requires Phases 21 and 22 done. Last numbered phase; stretch backlog items get their own mini-plans when reached.
>
> **Knowledge companion:** background concepts for this phase — statelessness as scaling prerequisite, HPA on the measured bottleneck, pod-kill drills, failure isolation and blast radius, security hardening checklist, runbook repeatability — are taught in [`phase-23-scaling-hardening-knowledge.md`](phase-23-scaling-hardening-knowledge.md). Read it before binding the HPA and scripting the drills.

---

## 1. Concepts you are learning in this phase

### 1.1 Statelessness makes scaling boring

Horizontal scaling (HPA) only works because sessions/state were designed out of pods earlier: context from tokens (Phase 15), writes transactional (Phase 17), consumers idempotent (Phase 18). Drills surface any hidden in-memory assumption.

### 1.2 Blast radius and graceful degradation

Killing inventory must trigger the Phase 19 manual-override path; killing notifications must degrade the bell (Phase 18), not workflows; killing core must resume from outbox/DB truth. Each drill's UI degradation must match its runbook — surprises are failures.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| HPA on measured bottleneck | Autoscaling targets evidence (Phase 21), not guesses | Replica counts by folklore |
| Pod-kill drills per service | Failure isolation is proven, not assumed | “Should be fine in prod” |
| Hardening checklist | Non-root containers, secrets handling as code review items | Rootful containers with baked secrets |

---

## 2. Where this phase sits

- **Depends on:** Phase 21 measured bottleneck, Phase 22 k3d deployments, Phases 18–19 degradation paths.
- **Unlocks:** stretch backlog mini-plans (embeddings similarity, category tooling, due-date timers, operators, CI pipeline — see plan §4 stretch list).
- **Out of scope:** cloud/multi-region, chaos tooling beyond the named drills.

---

## 3. What you will build

1. **HPA** targeting the Phase 21 bottleneck metric (with min/max replicas from measurements).
2. **Pod-kill drills:** inventory fallback (Phase 19 override), notification backfill (Phase 18), core restart/resume — each scripted in the runbook.
3. **Security checklist applied:** non-root containers, secrets handling (Secrets only, no image-baked credentials), least-privilege service accounts where applicable.
4. **Runbook completion:** every drill repeatable from runbook text alone by a fresh operator.

---

## 4. UI test (exact script) — under scripted multi-org load

1. Load runs → pods scale per HPA; zero lost or duplicated steps.
2. Kill inventory pod mid-flow → manual-override path engages, flagged in history; recover → counts consistent.
3. Kill notification pod → bell degraded, flows continue; restart → backfill, no duplicates.
4. Restart core pods → in-flight requests resume correctly (pinned versions intact).

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Drills repeatable from runbook text alone (fresh-operator test).
- [ ] Under multi-org load: zero lost/duplicated steps; UI degradation matches runbook per drill.
- [ ] Security checklist items verified (non-root, secrets handling); HPA bound to the measured bottleneck.
- [ ] Close the phase: tick Phase 23 in `README.md`, learning-log paragraph, commit naming Phase 23. Stretch backlog gets mini-plans only when reached.

## 6. Comprehension check

<details>
<summary>1. Why must HPA target the measured bottleneck specifically?</summary>

Scaling the wrong resource wastes money and fixes nothing; Phase 21 identified the binding constraint with data.
</details>

<details>
<summary>2. What does a drill prove that a unit test cannot?</summary>

Cross-process behavior under real failure: timeouts, fallbacks, backfill, and operator procedure — the emergent properties tests mock away.
</details>

## 7. Common pitfalls

- **Hidden per-pod state:** sessions/files/caches in pods break HPA and drills — find them now, not in production.
- **Drills without runbook updates:** undocumented recovery is luck, not a capability.
- **Hardening as vibes:** checklist items are verified one by one (e.g. `runAsNonRoot` actually set), not asserted.

## 8. After Phase 23 — stretch backlog

Own mini-plans when reached (plan §4): similar-request embeddings (never for permissions/graph edits), per-org category tooling, step delegation, due-date timers, Kafka/Postgres operators, CI pipeline. Each follows the same guide pattern as Phases 1–23.
