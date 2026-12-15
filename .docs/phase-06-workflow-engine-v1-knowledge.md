# Phase 6 Knowledge — Workflow Execution, StepInstances, Eligibility & Segregation

> **Purpose:** the background knowledge Phase 6 assumes. The *build instructions and UI test* live in [`phase-06-workflow-engine-v1.md`](phase-06-workflow-engine-v1.md); this file teaches the concepts behind them — graph execution semantics, the StepInstance state machine, eligibility from assignments, segregation of duties, `advance()` invariants, inbox derivation, and the stepper.
>
> Prerequisites: previous phase knowledge in [`phase-05-purchase-requests-knowledge.md`](phase-05-purchase-requests-knowledge.md) (requests in `in_flow` with pinned versions), plus [`phase-02-multi-org-foundation-knowledge.md`](phase-02-multi-org-foundation-knowledge.md) §1/§7 (assignments, seeded graphs). Read in order.

---

## 1. Graph execution — walking the pinned graph, node by node

A **WorkflowVersion** is a directed graph: `nodes[]` + `edges[]` JSONB (P02 knowledge §7), using only the six FlowNode types (plan §1): `start`, `approval{role}`, `expert_review{role, outcome}`, `condition{field,op,value}`, `notify{role,message}`, `end{result}`. Phase 6 executes the **linear subset**: each node has at most one next node, and the seeded v1 graph is linearized to `direct_manager → it_manager → end`.

**Graph execution semantics** means the engine is a *walker*, not a hardcoded two-step list (guide §7): it starts at `start`, activates the node the edge points to, waits for that node's decision, then follows the outgoing edge. Phase 10 adds branches (`condition`, `expert_review` outcomes) by extending this walker — same structure, more node kinds. If you hardcode "step 1 manager, step 2 it_manager", Phase 10 forces a rewrite.

```mermaid
flowchart LR
  A["Submit pins version<br/>(Phase 5)"] --> B["activate_node(start)"]
  B --> C["StepInstance: approval{direct_manager}"]
  C --> D{"approved?"}
  D -->|yes| E["StepInstance: approval{it_manager}"]
  D -->|no, comment| F["end{rejected}"]
  E -->|yes| G["end{fulfilled}"]
  E -->|no, comment| F
```

The engine reads the **pinned** version from the request (P05 knowledge §4), never the org's current assignment — reassigning a category mid-flight must not reroute a running request.

## 2. StepInstance — one execution record per node activation

A **StepInstance** is the per-request record of one node activation (plan §1): `{workflow_version_id, node_id, assigned_role, eligible_persons[], status, decision/comment/actor/outcome JSON}`. Its **status** is a state machine:

```mermaid
stateDiagram-v2
  [*] --> pending : node activated, eligibles resolved
  pending --> approved : eligible actor approves
  pending --> rejected : eligible actor rejects (+comment)
  pending --> skipped : Phase 10 condition bypasses node
  pending --> completed : non-decision node (notify/start) finishes
  approved --> [*]
  rejected --> [*]
  skipped --> [*]
  completed --> [*]
```

Why store instances instead of one "current step" field on the request (§5)? Because each instance *is* the history: who acted, what they decided, their comment. The inbox (§6), the stepper (§7) and later notifications (Phase 16) all derive from these rows — no second source of truth to drift.

## 3. Eligibility — who may act, resolved at activation from assignments

**Eligibility** answers "who is allowed to decide this stepinstance?" It is computed **at activation time** from `Assignment` rows (P02 knowledge §1.1): persons holding an assignment in the **request's organization** (not the clicker's current UI org — P05 knowledge §2) whose `roles[]` contains the node's role. For `approval{direct_manager}` the role resolves specially: the request org's unit manager, via `OrgUnit.manager_person_id` (P02 knowledge §5).

Resolving at activation (not at submit, not at click time) matters because assignments change while requests fly: a newly appointed `it_manager` should see pending IT steps; a departed one should not. The graph stays pinned (§1); the *people* are current. Eligibility is a snapshot stored on the StepInstance (§2) — the inbox and the decision check both read that snapshot, so "was this person eligible?" stays answerable later even if assignments change again.

## 4. Segregation of duties — actor ≠ requester, always

**Segregation of duties** (plan §1 StepInstance, §5): the actor who approves/rejects a step must **≠ the requester**. This is a hard invariant, checked server-side at decision time — the UI test tries it via API (guide §4 step 3), because any UI-only hide is bypassable (P04 knowledge §3).

Mechanism: at activation, remove the requester from `eligible_persons` even if they hold the matching role (Sara, Org1-IT `expert`, submitting her own request must not appear as its own approver). At decision time, re-check `actor != requester` **and** `actor ∈ eligible_persons` (§3) **and** status is still `pending` (§5). All three, every decision.

## 5. `advance()` invariants — out-of-order progress is impossible

`advance(request)` is the engine operation that moves a request one node forward. Its **invariants** (rules that must always hold, P01 knowledge §2.2) are the done-when made formal:

| Invariant | Mechanism |
|---|---|
| Exactly one `pending` StepInstance per in-flight request | Activation creates one; decision closes it before the next activates |
| A node decides only from `pending` | Decision function rejects any non-`pending` instance |
| Next node comes from the pinned graph's edge | Walker follows `edges[]` of the pinned version (§1) |
| Rejection ends the flow | `rejected` → `end{rejected}`; no further activation |
| Actor eligible + ≠ requester | §3, §4 checks at decision time |

**Out-of-order impossibility** follows: there is no API to "activate step 3" — activation happens only inside `advance()` after the current pending instance is decided. A test that tries to decide a not-yet-activated or already-decided step must fail (guide §5). Completion maps the reached `end` node's `result` onto the request: `fulfilled` or `rejected` (plan §1 flow).

## 6. Inbox — a derived view, reached through chat

The **inbox** is not a table: it is the query "StepInstances in `pending` status whose stored `eligible_persons` contain the current person" (§2, §3). Because eligibility is snapshotted at activation, the inbox is exact even if assignments later change. Per the UI invariant (plan §5) the inbox is reached by a chat command (`show_inbox`, P03 knowledge §8) — clicking Inbox posts the typed command; approve/reject buttons inside it likewise emit commands through `ChatRouter` with their confirmation/permission pipeline (P04 knowledge §1–§3).

Reject requires a **comment**: the decision payload must carry non-empty comment text, else the decision is refused explicitly (P01 knowledge §1.1). Approval may carry an optional comment. Both are stored on the StepInstance (§2).

## 7. Stepper — a pure render of instances over the pinned graph

The **stepper** on request detail renders progress: pinned graph nodes in order, each decorated by its StepInstance status (§2) — pending highlighted, approved checked, rejected terminal. It is a **pure function** of `(pinned version graph, StepInstances)` (cf. P02 knowledge §8 chart purity): same inputs, same picture, no hidden client state. That purity is what lets Phase 9 overlay the same data on a graph canvas without re-deriving anything.

Org divergence becomes visible here: Sara's Org1 request steps `direct_manager → it_manager → end{fulfilled}` under Org1's pinned v1, while her Org2 request follows Org2's different pinned graph with a visibly different approver order (guide §4 step 2) — same engine, different pin.

## 8. Worked example — Sara's Org1 request, instance by instance

Sara submits an IT request in Org1 (P05 knowledge §9). The linearized seed graph (§1) produces exactly two decision StepInstances; here is the full trace the stepper renders (§7):

| # | StepInstance created | Eligible snapshot (§3) | Decision | Engine follows edge to |
|---|---|---|---|---|
| 1 | `approval{direct_manager}`, `pending` | Manager of Sara's primary Org1 unit (`manager_person_id`); Sara removed (§4) | Approve (+ optional comment) → `approved` | `approval{it_manager}` |
| 2 | `approval{it_manager}`, `pending` | Org1 assignments with role `it_manager`; Sara removed | Approve → `approved` | `end{fulfilled}` → request `fulfilled` |
| — | (variant) step 1 or 2 rejects with comment | — | `rejected` (comment required, §6) | `end{rejected}` → request `rejected`, no step 2 created |

And the negative traces the tests must prove (guide §5):

| Attempt | Why it must fail |
|---|---|
| Sara approves her own step 1 via API while holding a matching role | Segregation: actor = requester (§4) |
| IT manager decides step 2 before step 1 is decided | No step-2 instance exists yet; `advance()` is the only creator (§5) |
| Manager re-decides step 1 after approving | Status is `approved`, not `pending` (§2, §5) |
| Org2 `it_manager` approves the Org1 request | Eligibility snapshot is Org1-scoped (§3) |
| Org1 admin reassigns IT→v3 mid-flight | Engine reads the pin (Org1-IT v1), not the current assignment (§1) |

The Org2 run differs only in the pinned graph (P05 §9): its stepper shows Org2's own approver order — same engine code, different graph, different people.

### 8.1 Engine operations implied by the invariants

The invariants of §5 dictate a tiny, closed operation set — if your engine needs more, it is probably breaking one:

| Operation | Trigger | Guards it must apply |
|---|---|---|
| `activate_next(request)` | submit, or after a decision | request is `in_flow`; no other `pending` instance; next node exists in pinned graph |
| `decide(instance, actor, decision, comment)` | inbox Approve/Reject command | instance `pending`; actor ∈ snapshot; actor ≠ requester (§4); reject ⇒ comment present (§6) |
| `complete(request, end_node)` | edge reaches `end{result}` | map `result` → request status (§5); no further activation |

Every other action a user might imagine ("skip to step 2", "reassign step", "approve for someone else") is absent by design in v1 — Phase 10 adds `condition` skipping and `expert_review` outcomes *inside* `activate_next`/`decide`, without new entry points. Keeping the surface this small is what makes the out-of-order test (§5) provable rather than aspirational.

### 8.2 Reading the stepper like an auditor

- Walk the instances in creation order: statuses must read `approved, approved, …` ending at an `end` node, or `approved…, rejected` (comment attached) at `end{rejected}`.
- Any `pending` instance must be the **last** one — a `pending` followed by anything else means §5 was violated.
- Every decision row names its actor; no actor equals the requester (§4); every `rejected` row carries a comment (§6).

## 9. Pitfalls expanded

- **Advancing from the current assignment instead of the pinned version** → mid-flight reassignment reroutes (§1). Always the request's pin.
- **Hardcoded two-step list** → Phase 10 branches rewrite the engine. Walker over nodes/edges (§1).
- **Eligibility from the clicker's UI org** → cross-org step visibility. Request org + stored snapshot (§3).
- **Skipping segregation** ("the UI hides own requests") → API self-approval. Server checks §4, tested via API.
- **A mutable "current step" field on the request** → history lost, inbox needs a second source. StepInstances only (§2).
- **Deciding an already-decided step** (double-click/retry) → status guard `pending` only (§5); same lesson as P04 double-submit.
- **Reject without comment accepted** → unauditable rejection. Comment required (guide §5, §6).
- **Resolving eligibles at submit** → stale people for later steps. Resolve per activation (§3).

## 10. Glossary

| Term | One-line meaning |
|---|---|
| Graph execution / walker | Engine follows pinned `nodes`/`edges` one activation at a time |
| Node activation | Creating the StepInstance for the next node on the current edge |
| StepInstance | Per-node execution record: role, eligibles, status, decision/comment/actor |
| Eligible persons | Snapshot at activation: role-matching assignments in the request org, requester removed |
| `direct_manager` | Special role resolved via `OrgUnit.manager_person_id` of the request's unit |
| Segregation of duties | Actor ≠ requester, enforced server-side at every decision |
| `advance()` invariants | One pending step; decide only from `pending`; next from pinned edge |
| Inbox | Derived query: pending instances whose snapshot includes the current person |
| Stepper | Pure render of (pinned graph × StepInstances) on request detail |

**Next step:** the hands-on sequence — engine `advance()` + inbox first, stepper second, segregation + out-of-order tests throughout — is in [`phase-06-workflow-engine-v1.md`](phase-06-workflow-engine-v1.md) §3–§5.
