# Phase 10 Knowledge — Branches, Conditions, Stock Check, Category-Scoped Approval

> **Purpose:** the background knowledge Phase 10 assumes. The *build instructions and UI test* live in [`phase-10-branches-conditions-stock.md`](phase-10-branches-conditions-stock.md); this file teaches backend-deterministic condition evaluation, branch/skip semantics of `StepInstance`s, `expert_review` outcome routing, **category-scoped purchase approval**, in-graph amount thresholds, stock adjustments with reason, and per-org v2 divergence testing.
>
> Prerequisites: Phase 9 knowledge (pure graph rendering, pinned-version overlays) in [`phase-09-flow-visualization-knowledge.md`](phase-09-flow-visualization-knowledge.md). Read in order.

---

## 1. Conditions — the graph asks a question, the backend answers

A **condition** node `condition{field, op, value}` is a yes/no question embedded in the graph (plan §1): "is `field` `op` `value`?" — e.g. `condition{amount, >, 500000000}` means "amount greater than 500M IRR (Iranian rials; amounts are `Decimal`, plan §5)".

**Evaluation** means computing the answer and taking exactly one outgoing branch. Phase 10 has two condition kinds:

| Condition | Field comes from | Example |
|---|---|---|
| Category condition | The request's pinned category (§4) | `field=category, op==, value=IT` |
| Amount condition | The request total (lines × prices, Phase 5) | `field=amount, op=>, value=<threshold in graph>` |

**Backend-deterministic** is the key phrase, unpacked:

- **Backend** = computed by server-side services (`workflow` engine, plan §3), never by the browser and never by an LLM. The UI only *displays* the outcome ("CTO step skipped — amount ≤ threshold").
- **Deterministic** = same request + same pinned version → same branch, every time, reproducible in a test. This is the plan §5 invariant: *money-path decisions stay deterministic; the LLM never touches them* (guide §1.2).
- The threshold is **data inside the version graph**, not a global setting (§5) — so two versions can honestly disagree about "expensive".

Why so strict? Because a branch decides *who must approve spending money*. If that decision could vary by client code version or model mood, audit becomes impossible: "why did the CTO never see this?" must have one provable answer.

## 2. Branch and skip semantics — recording the road not taken

When a condition evaluates, execution follows one outgoing edge. The other branch's nodes are never activated. Their `StepInstance`s are recorded as **`skipped`** (status enum in plan §1: `pending|approved|rejected|completed|skipped`).

A `StepInstance` is one node's execution record *for one request* — created when the engine reaches (or deliberately passes over) that node.

`Skipped` preserves facts that deletion would destroy:

- **History honesty:** the stepper/graph overlay (Phase 9) can show "CTO — skipped (amount below threshold)" instead of a mysterious gap. The branch *was evaluated*; the graph proves it.
- **Audit:** regulators and learners alike can reconstruct *why* no CTO approval exists for this purchase.
- **Testability:** engine tests assert `cto_step.status == skipped` — a positive claim, not an absence.

Rules of the semantics:

1. A skipped step never becomes pending later. Reaching it again requires a new evaluation (impossible in a DAG-shaped purchase flow; cycles are rejected by the Phase 11 validator).
2. Skipped ≠ failed. It does not block completion, unlike `rejected`, which routes to `end{rejected}` with a required comment.
3. Every node on every evaluated path gets a StepInstance in exactly one terminal-ish state, so the overlay (Phase 9 §6) is always complete.

## 3. `expert_review` — a human supplies the outcome the graph routes on

`expert_review{role, outcome}` is the one node type whose branch depends on a **human decision**, not a computed field. It pauses the flow: an eligible expert (resolved from assignments in the request org, actor ≠ requester — plan §1 segregation of duties) opens the inbox action, sees live stock, and chooses an **outcome**:

- `in_stock` → route to the issue path (warehouse manager issues from stock).
- must-buy (any other outcome value) → route to the purchase-approval path (§4).

The inbox shows **live stock** (current quantity per warehouse in the active org) so the expert decides with data, not memory. The buttons (`In-stock` / `Must-buy`) emit typed commands through the chat pipeline and record the choice in the StepInstance's outcome JSON.

Note what the expert does *not* do here: they do not approve the purchase, and they do not set quantities. They answer one factual question — "do we already have this?" — and the graph routes on the answer. That separation (fact vs approval) is why the type is `expert_review`, not `approval`.

```mermaid
flowchart TD
  A[Submit<br/>category pinned] --> B[approval: direct_manager]
  B --> C[expert triage<br/>confirm or reject category]
  C --> D{condition: category}
  D -->|IT| E[expert_review: IT expert<br/>stock check]
  D -->|Support| F[expert_review: Support<br/>stock check]
  E -->|in_stock| G[warehouse manager issues]
  F -->|in_stock| G
  E -->|must-buy| H[approval: it_manager<br/>IT branch ONLY]
  F -->|must-buy| I[approval: Support manager<br/>Support branch ONLY]
  H --> J{condition: amount > threshold<br/>in graph}
  I --> J
  J -->|yes| K[approval: cto]
  J -->|no: cto skipped| L[notify: procurement]
  K --> L
  L --> M[end: purchase_requested]
```

## 4. Category-scoped purchase approval — the rule this phase exists to teach

> **The rule (explicit user correction, plan §1 seeded flow):** a must-buy **IT** purchase is approved by the **IT manager** (`approval{it_manager}` on the IT branch). A must-buy **Support** purchase is approved by the **Support manager** (`approval{unit_manager}` of the Support unit). **Never cross categories:** the IT manager never approves a Support purchase, and the Support manager never approves an IT purchase.

Why the category condition exists at all: the two branches converge *after* the purchase approval (amount condition → CTO → procurement), but the purchase approver is category-scoped because:

- **Accountability:** the IT manager owns IT spend; the Support manager owns Support spend. Cross-approval would let one budget owner spend another's money.
- **Eligibility resolution:** pending steps resolve eligible persons from assignments *in the request org* with the node's role (plan §1). If the IT branch wrongly carried `it_manager` for a Support request, the engine would look for IT managers and find... the wrong accountable person, or nobody.
- **Determinism:** §1's condition evaluation is what makes the routing provable. One category value, one branch, one approver role — testable exactly.

Mechanics to get right:

1. The category used for routing is the request's **submitted category** (fixed at submit, Phase 5). Triage (§6) confirms or rejects it; it never re-categorizes (plan §6 Q2), so the branch decision can never flip mid-flight.
2. Each branch carries its *own* approval node with its own role. The graph (Phase 9 overlay) shows both boxes, one `completed`/`pending`, the other `skipped` — visual proof of §2 semantics.
3. The converged amount condition (§5) sits *after* both branches, so CTO logic is written once, not duplicated per category.

The guide's UI test makes this a literal script step: repeat the must-buy run as a **Support** request → the **Support manager** approves, *not* the IT manager (guide §4 step 3).

## 5. Amount threshold in the graph — policy per version, not per planet

The amount condition's `value` (e.g. `500000000`) lives **inside the `WorkflowVersion` graph JSON**. Consequences:

- **Per-version policy:** v2 can say "CTO above 500M"; v3 (Phase 11) can raise it to 800M. Publishing v3 changes nothing until reassignment (§8, Phase-11 knowledge) — because the threshold is version data, not live config.
- **Pinned honesty:** an in-flight request evaluates against its pinned version's threshold. Raising a threshold never retroactively skips a CTO step on a live request.
- **No global settings table** for thresholds (plan §5): a global value would silently rewrite every version's policy at once, breaking pinning and divergence.
- The condition node is evaluated by the backend engine from the request total (§1). The frontend renders the resulting branch; it must contain no threshold numbers of its own.

The guided exercise in Phase 11 (clone v2 → raise threshold → publish v3) only makes sense because of this placement: the threshold *is* the graph.

## 6. Triage — confirm or reject, never re-categorize

Between direct-manager approval and the category condition sits **expert triage** in the seeded flow (plan §1): an expert confirms the submitted category is right, or rejects with a comment.

- **Confirm** lets the category condition evaluate on the submitted value (§4).
- **Reject-with-comment** routes to `end{rejected}` like any rejection — the requester fixes and resubmits as a new request.
- **Re-categorize** (silently changing IT→Support mid-flight) is explicitly out of scope in v1 (plan §6 Q2): it would change which `WorkflowAssignment` *should* have applied, invalidating the pin. Keeping triage confirm/reject-only is what keeps assignment resolution deterministic.

## 7. Stock admin adjustments — quantity changes with a reason

**Stock** is quantity per `(warehouse, item)` in one org (Phase-2 knowledge §1.2). Phase 10 adds a stock admin UI: adjust a quantity in the **active org**, per warehouse, **always with a reason** (write-command pattern from Phase 4: typed command → confirmation card → execute → audit).

- The **reason** is recorded (e.g. "annual count correction", "damaged units") — stock is money-shaped data; unexplained deltas are indistinguishable from theft or bugs.
- Adjustments are **active-org scoped** and permission-gated (warehouse manager / org admin per registry). Cross-org adjustment is impossible: the warehouse belongs to its org (tenancy, Phase-2 knowledge §2).
- An **adjustment** here is a quantity correction, distinct from Phase 14's movement ledger (receive/issue with request references). Phase 10 keeps it simple: set/apply delta + reason + actor, auditable.
- Live stock shown in `expert_review` (§3) is exactly this quantity — so a recent adjustment is visible to the expert immediately. Stale numbers would route purchases wrongly.

Quantity-only is the v1 model (plan §1). Units, batches, and expiry are later concerns; the reason-and-audit discipline is the transferable lesson.

## 8. Per-org v2 divergence — same library, different live rules

Phase 10 publishes v2 graphs and assigns **Org1 and Org2 different versions on purpose** (plan §4 Phase 10, seeded in Phase 2). The divergence test proves execution — not just drawing — differs:

1. Run the three scripted Org1 cases: in-stock issue; must-buy below threshold (CTO `skipped`); must-buy above threshold (CTO pending blocks).
2. Repeat the must-buy case in Org2 with the same item: Org2's version (e.g. an extra approval) shows in stepper/graph; Org1's version would show differently.
3. Assert pinning under reassignment: reassigning a category (Phase 11 mechanics) never alters an in-flight request's version or its already-recorded skips.

This is the done-when: *engine tests cover branch + skip + pinning under reassignment* (guide §5). Divergence that only exists in drawings would pass a screenshot test and fail production; divergence in executed StepInstances is real.

## 9. Pitfalls expanded (guide §7, with the mechanism)

- **Cross-category approval.** Routing Support must-buys to `it_manager` (or vice versa) breaks budget accountability and eligibility (§4). Mechanism of the bug: one shared approval node after the condition, instead of one per branch. Fix: category-scoped node per branch, converge *after* approval.
- **Condition logic in the UI or LLM.** The browser/LLM cannot be the branch authority — versions drift, models vary (§1). Fix: engine evaluates; UI displays outcomes only.
- **Deleting untaken steps instead of skipping.** Loses the audit proof that the branch was evaluated (§2). Fix: `skipped` StepInstances, always recorded.
- **Threshold in global settings.** Silently rewrites policy for pinned versions and all orgs at once (§5). Fix: value lives in the graph; change = publish new version.
- **Re-categorizing at triage.** Invalidates the pinned assignment the request submitted under (§6). Fix: confirm/reject only.
- **Editing published v1 graphs to make v2.** Destroys history for every pinned request. Fix: v2 is a new immutable version; Org1/Org2 reassignment is explicit (Phase 11).
- **Stock adjustment without reason or scope.** Unexplained, cross-org quantity changes corrupt the signal `expert_review` depends on (§7). Fix: reason required, active-org warehouse only, audit entry.

## 10. Glossary

| Term | One-line meaning |
|---|---|
| Condition node | `condition{field,op,value}` — a yes/no question whose answer picks one branch |
| Backend-deterministic | Server-computed, same inputs → same branch, every time; LLM/UI never decide |
| Branch | One outgoing path from a condition/outcome; untaken branches are `skipped` |
| Skipped | StepInstance status meaning "evaluated, not taken" — kept for history/audit |
| `expert_review` | Human outcome step (`in_stock` vs must-buy) that routes the graph |
| Category-scoped approval | IT must-buy → IT manager; Support must-buy → Support manager; never crossed |
| Amount threshold | The `value` in the graph's amount condition; per-version policy, not a global setting |
| Triage | Expert confirms submitted category or rejects with comment; never re-categorizes (v1) |
| Stock adjustment | Quantity correction per warehouse in active org, always with a recorded reason |
| Divergence | Org1 and Org2 deliberately running different versions of the same category flow |

**Next step:** the hands-on sequence — publish v2 graphs, backend condition evaluation, stock-check action, stock admin UI, three scripted runs — is in [`phase-10-branches-conditions-stock.md`](phase-10-branches-conditions-stock.md) §3–§5.
