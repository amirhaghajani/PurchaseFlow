# Phase 23 Knowledge — Statelessness, HPA, Pod-Kill Drills, Blast Radius, Security Hardening

> **Purpose:** the background knowledge Phase 23 assumes. The *build instructions and UI test* live in [`phase-23-scaling-hardening.md`](phase-23-scaling-hardening.md); this file teaches the concepts behind them — why statelessness makes scaling boring, metrics-based HPA, pod-kill/chaos drills as proof, failure isolation, the security-hardening checklist, and runbook repeatability.
>
> Prerequisites: previous phase knowledge in [`phase-22-kubernetes-k3d-knowledge.md`](phase-22-kubernetes-k3d-knowledge.md) (Deployments, probes, requests/limits), plus Phase 21 baselines and Phase 20/18/19 degradation paths. Read in order.

---

## 1. Statelessness — the prerequisite HPA silently assumes

**Horizontal scaling** — adding *more pods* of the same service — only works if any pod can serve any request. That requires **statelessness**: no per-pod memory of users, files, or progress that a replacement pod would lack.

PurchaseFlow was designed toward this all along; audit where state actually lives:

| State kind | Where it lives here | Pod-safe? |
|---|---|---|
| Identity/session | JWT from account (Phase 15); “Act as” is dev-only | Yes — any pod verifies the same token |
| Active org / person context | Re-derived server-side per request (Phase 2 knowledge §2) | Yes — nothing in pod memory |
| Domain data (requests, steps, stock) | Postgres, `organization_id`-scoped | Yes — shared truth, transactional |
| Events in flight | Outbox TX + Kafka (Phase 17), idempotent consumers (Phase 18) | Yes — restart resumes, dedupe protects |
| Unsaved editor state | Browser only (plan §0 exception) | Yes — never persisted server-side |
| ⚠ Anything in pod memory/disk (caches-as-truth, local files, sticky sessions) | Pod-local | **No — this is what drills hunt** |

One honest nuance: *caches* are fine if losing them is merely slow (cold cache → rebuild from DB). State-as-truth in a pod is the bug.

## 2. HPA — metrics-based scaling with min/max bounds

The **Horizontal Pod Autoscaler (HPA)** watches a metric and adjusts a Deployment's replica count to hold a target:

> **HPA** — “keep *metric ≈ target* by adding/removing pods, between min and max replicas”.

| Knob | Meaning | PurchaseFlow choice |
|---|---|---|
| Target metric | The Phase 21 **measured bottleneck** (guide §1.2 table: “HPA on measured bottleneck”), exposed via Phase 20 metrics/custom-metrics | The resource/ signal that actually saturated in §21 runs — e.g. CPU if CPU bound the system, or a request-rate/latency signal if that did |
| `minReplicas` | Floor (availability even at quiet times) | Small floor from baselines (e.g. 2 for core) |
| `maxReplicas` | Ceiling (cost/safety bound) | From baselines + node capacity; never unbounded |

Behavior to know: scale-up reacts (after a measurement delay) when load pushes the metric over target; scale-down is deliberately slower with a stabilization window so pods don't flap. A minimal shape:

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: core }
  minReplicas: 2
  maxReplicas: 6
  metrics: [{ type: Resource, resource: { name: cpu,
    target: { type: Utilization, averageUtilization: 70 } } }]
```

(Adjust the metric to the Phase 21 finding — the *evidence*, not this example, picks it.)

## 3. Pod-kill drills — chaos practice, scoped and scripted

A **drill** here is a *scripted, deliberate failure* with expected UI behavior written down in advance. (Chaos engineering generally = hypothesize → inject fault → observe → fix; this phase practices the first three on named faults only — guide §2 “chaos beyond the named drills” is out of scope.)

| Drill | Fault injected | Expected degradation (runbook must match) | Recovery proof |
|---|---|---|---|
| Inventory pod killed | `kubectl delete pod` inventory mid-flow | Phase 19 manual-override path engages, **flagged** in history | Counts consistent after restart (§19-knowledge §7) |
| Notification pod killed | Delete notification pod | Bell degraded (Phase 18); approvals/stock unaffected | Restart → backfill, **no duplicates** |
| Core pod(s) killed/restarted | Delete/rollout-restart core | In-flight requests pause, then resume; pinned workflow versions intact | Stepper/history continuous; outbox flushes (Phase 17) |

Under scripted multi-org load (§20 dashboards watching), the UI test's bar is zero lost or duplicated steps (guide §5).

## 4. Failure isolation and blast radius

> **Blast radius** — how much of the system one failure can damage.
> **Failure isolation** — designing so that radius stays small: the failed part degrades, the rest keeps its promises.

The drills in §3 are isolation *proofs*, one per boundary built in Phases 18–19:

- Notification failure radius = the bell (supporting, Phase 1 knowledge §2.1) — never approvals.
- Inventory failure radius = the live stock-check — answered by the flagged manual override, never silent invention.
- Core pod death radius = brief pause — because state lives in Postgres/outbox (§1), any healthy pod resumes the same request, still pinned to its submitted version (plan §1).

“Surprises are failures” (guide §1.2): if killing a pod degrades something the runbook didn't predict, the drill found a design bug, not a drill bug.

## 5. Security hardening checklist — verified, not vibes

**Hardening** = reducing attack surface and privilege, item by item, with evidence. The phase's checklist (guide §3.3), taught as mechanisms:

| Item | Mechanism | Verify by |
|---|---|---|
| **Non-root containers** | Image runs as a created user (`USER` in Dockerfile, Phase 1 knowledge §6.3); pod spec `runAsNonRoot: true` forbids root | `kubectl exec … whoami` shows non-root; pod spec inspection |
| **Secrets handling** | Credentials only in Secret objects (Phase 22 §6); never baked in images, never committed manifests with literal values; `.env` stays gitignored | Grep repos/images for credential strings; image history clean |
| **Least privilege** | Service accounts get only needed permissions; pods get no cluster-admin by default; network exposure only via Ingress | `kubectl describe` SA/RBAC review; no default-SA abuse |
| Image hygiene (supporting) | Pinned base-image tags (not floating `latest`), minimal base, read-only-ish runtime assumptions | Dockerfile review (§6 Phase 1 knowledge) |

Each line is a yes/no check with an observation attached — “we're probably secure” fails the phase's done-when exactly as an unmeasured k6 number fails Phase 21.

## 6. Runbook repeatability — the fresh-operator test

> **Runbook** — the written procedure (commands, expected output, rollback) for operating a drill/deploy/recovery.

Both Phase 22 (clean k3d from runbook alone) and this phase end with the same test: **a fresh operator, following only the document, succeeds unaided**. Repeatability is what converts drills from luck into capability (guide pitfalls: “undocumented recovery is luck, not a capability”):

1. Every drill's steps, expected UI degradation (§3–§4), and recovery check are written *before* considering it done.
2. Surprises found mid-drill are runbook edits (or design fixes) in the same phase — not tribal notes.
3. Dashboards (§Phase-20) are the runbook's instruments: each drill names which panel proves recovery.

### 6.1 Drill safety rules (so the proof stays a proof)

Drills are controlled failures, not accidents. Non-negotiables:

1. **One fault at a time.** Kill inventory *or* notifications *or* core (§3) — stacking faults
   destroys attribution, exactly like tuning-things-at-once in Phase 21 §5.
2. **Prediction written first.** Expected degradation (§4) is recorded before injecting;
   a surprise is then automatically a finding.
3. **Abort criteria.** If real user-visible damage exceeds the predicted blast radius,
   stop the drill, restore (rollout/undo, Phase 22 §5), and fix the design — finishing the
   script is never the goal.
4. **Load present, dashboards on.** Drills run under the scripted multi-org load (§3) with
   Phase 20 panels watched; a quiet-system kill proves almost nothing.
5. **Log verdicts like baselines.** Lost/duplicated step counts and recovery times join the
   runbook (§6) as measured numbers (Phase 21 honesty rule), reusable next drill.

### 6.2 Drill log entry (template)

One entry per drill (§3), kept with the runbook:

| Field | Example |
|---|---|
| Fault + time | “inventory pod deleted, 14:02, under 50-VU scenario” |
| Predicted degradation | “expert step → manual override, flagged” (written first, §6.1) |
| Observed | “matched; override flag visible; no step lost” |
| Evidence | Dashboard panel names + step counts (lost=0, duplicated=0) |
| Follow-up | “none” — or the design/runbook fix filed same-phase |

## 7. Pitfalls expanded

- **Hidden per-pod state** (in-memory sessions, files, caches-as-truth) → HPA adds pods that disagree; drills corrupt flows mysteriously. Fix: §1 audit — state in Postgres/Kafka/token, caches rebuildable only (§1).
- **HPA on a guessed metric** → scales the wrong resource; cost up, bottleneck unmoved. Fix: target = Phase 21 measured constraint (§2).
- **Unbounded replicas** → runaway cost/load amplification during an incident. Fix: `maxReplicas` ceiling always (§2).
- **Drills without runbook updates** → recovery knowledge evaporates with the operator. Fix: fresh-operator test (§6).
- **Hardening as vibes** → root containers and baked secrets “probably fine”. Fix: per-item verification table (§5).
- **Killing pods during quiet hours only** → drills miss the load interaction (HPA + failure together). Fix: drills under scripted multi-org load (§3), dashboards on.
- **Slow scale-down flapping blamed on HPA** → stabilization windows misunderstood as brokenness. Fix: §2 behavior note — check the window before “fixing” it.

## 8. Glossary

| Term | One-line meaning |
|---|---|
| Statelessness | No per-pod truth; any pod can serve any request |
| Horizontal scaling | Adding more identical pods (vs bigger single machines) |
| HPA | Autoscaler: metric vs target → replica count, within min/max |
| Min/max replicas | Availability floor / cost ceiling for scaling |
| Stabilization window | Delay before scale-down, preventing pod flapping |
| Pod-kill drill | Scripted deliberate pod deletion with predicted degradation |
| Chaos drill (practice) | Hypothesize → inject fault → observe → fix, on named faults |
| Blast radius | How much damage one failure can cause |
| Failure isolation | Bounding that radius by design (degrade one feature, keep core) |
| Hardening | Verified reduction of attack surface/privilege |
| Non-root / runAsNonRoot | Container user ≠ root, enforced in pod spec |
| Least privilege | Each identity holds only the permissions it needs |
| Runbook | Written operating procedure proven by the fresh-operator test |
| Fresh-operator test | Uninitiated reader succeeds from the document alone |

**Next step:** bind HPA to the Phase 21 bottleneck, script and run the three pod-kill drills under load, verify the hardening checklist item by item, and prove runbook repeatability in [`phase-23-scaling-hardening.md`](phase-23-scaling-hardening.md) §3–§5. That closes the numbered phases; stretch backlog items then get their own mini-plans (guide §8).
