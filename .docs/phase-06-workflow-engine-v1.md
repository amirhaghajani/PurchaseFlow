# Phase 6 — Workflow Engine v1: Linear Execution of the Assigned Version, Inbox, Stepper

> **Goal in one sentence:** Submitted requests actually move: the engine walks the pinned version's graph (linear v1), activates steps for eligible people, and records approve/reject decisions until the end node.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 6. Requires Phase 5 done.
>
> **Knowledge companion:** background concepts for this phase — graph execution semantics over the pinned version, StepInstance state machine, eligibility from assignments (role match in the request org, resolved at activation), segregation of duties (actor ≠ requester), `advance()` invariants and out-of-order impossibility, inbox derivation, stepper as pure render — are taught in [`phase-06-workflow-engine-v1-knowledge.md`](phase-06-workflow-engine-v1-knowledge.md). Read it before building `advance()`.

---

## 1. Concepts you are learning in this phase

### 1.1 Graph execution semantics

`advance()` executes the **pinned** `WorkflowVersion` graph. Each activation creates a `StepInstance`: assigned role, eligible persons resolved from assignments in the request org, status `pending|approved|rejected|completed|skipped`, decision/comment/actor/outcome JSON. Actor must ≠ requester (segregation of duties).

```mermaid
flowchart LR
  A[Submit pins version] --> B[Activate first step]
  B --> C[Eligible persons<br/>from assignments]
  C --> D{Approve / reject<br/>comment required}
  D -->|approve| E[Advance to next node]
  D -->|reject| F[end rejected]
  E -->|end node| G[fulfilled / rejected]
```

### 1.2 Eligibility resolution

Who may act is computed at activation from role-matching assignments in the **request's** org — not the clicker's current UI org. Out-of-order advancement must be impossible.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Pinned version execution | Requests finish under starting rules | Reading the org's current assignment mid-flight |
| StepInstance as execution record | History/audit per node, inbox derivation | Stateless “current step” fields on the request |
| Segregation of duties | Requester cannot approve own step | Self-approval via API or UI |

---

## 2. Where this phase sits

- **Depends on:** Phase 5 (requests in `in_flow` with pinned versions), Phase 2 (assignments/roles).
- **Unlocks:** Phase 9 graph overlay, Phase 10 branches/conditions, Phase 14 receive/issue completion, Phase 16 notifications on step events.
- **Out of scope:** branches/conditions/stock checks (Phase 10), graph editing (Phase 11), notifications (Phase 16).

Seeded v1 graph is linearized for this phase: `direct_manager → it_manager → end`.

Split point: **engine + inbox first, then stepper**.

---

## 3. What you will build

1. **Engine `advance()`** over the pinned version (linear subset): activate next node, resolve eligible persons, enforce actor ≠ requester.
2. **Decisions:** approve / reject with required comment; rejection ends at `end rejected`.
3. **Inbox:** steps where the current person (via “Act as” switcher) is eligible — reached through chat commands per the UI invariant.
4. **Stepper on request detail:** visible progress + decision history.
5. **Completion:** fulfilled/rejected per end node; Org2's different assigned graph produces a visibly different approver order.

---

## 4. UI test (exact script)

1. Sara submits a request in Org1 → switch person to her Org1 manager → approve in inbox → switch to IT manager → approve → request fulfilled with full history.
2. Same flow in Org2 follows Org2's assigned graph (different approver order in the stepper).
3. Requester attempts to approve own step (UI/API) → segregation error.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Out-of-order advance is impossible (automated test).
- [ ] Pinned version unchanged if assignment later changes (test formalized in Phase 11).
- [ ] Inbox shows only steps where the current person is eligible; reject requires a comment.
- [ ] Close the phase: tick Phase 6 in `README.md`, learning-log paragraph, commit naming Phase 6.

## 6. Comprehension check

<details>
<summary>1. Why are eligible persons resolved at activation time?</summary>

Assignments can change while a request is in flight; resolving at activation applies current seats for that step while the graph itself stays pinned. The requester-exclusion also applies per step.
</details>

<details>
<summary>2. Why store StepInstances instead of just a status on the request?</summary>

Each node's decision, actor, comment, and outcome is the audit/history record — and the inbox and stepper both derive from it.
</details>

## 7. Common pitfalls

- **Advancing from “current assignment” instead of the pinned version:** mid-flight reassignment must not change a running request.
- **Skipping segregation of duties:** requester ≠ actor is a hard rule, tested via API.
- **Linear shortcuts that break Phase 10:** implement node-by-node execution over the graph structure, not a hardcoded two-step list.

## 8. Next phase preview — Phase 7

Benchmark harness: golden datasets, `command_routing` suite, fake-provider intelligence. See [`phase-07-benchmark-harness.md`](phase-07-benchmark-harness.md).
