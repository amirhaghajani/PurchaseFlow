# Phase 10 — Branches, Conditions, Stock Check: Seeded Workflows v2 (Per-Org Variants)

> **Goal in one sentence:** The linear engine grows real routing — category condition, expert stock-check with live stock, amount condition (CTO skipped or pending) — and Org1/Org2 run visibly different v2 variants.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 10 and §1 seeded flow. Requires Phases 6 and 9 done.
>
> **Knowledge companion:** background concepts for this phase — backend-deterministic condition evaluation, branch/skip semantics of StepInstances, `expert_review` outcome routing, category-scoped purchase approval (IT→IT manager, Support→Support manager, never crossed), in-graph amount threshold, stock adjustments with reason, per-org v2 divergence testing — are taught in [`phase-10-branches-conditions-stock-knowledge.md`](phase-10-branches-conditions-stock-knowledge.md). Read it before publishing v2 graphs.

---

## 1. Concepts you are learning in this phase

### 1.1 Branch / skip / outcome-step semantics

Nodes are only six types (`start`, `approval`, `expert_review`, `condition`, `notify`, `end`). `condition{field,op,value}` is evaluated **deterministically in the backend**; untaken branches' steps become `skipped`. `expert_review` pauses for an outcome (`in_stock` or must-buy) that routes the graph.

### 1.2 Money-path decisions stay deterministic

Stock quantities, amount thresholds (values live **in the graph**, per version — never global settings), category assignment, and approval routing are computed by backend services. The LLM never touches them (invariant since Phase 0).

```mermaid
flowchart TD
  A[Submit] --> B[Direct manager]
  B --> C[Expert triage: confirm/reject category]
  C --> D{Category}
  D -->|IT| E[IT expert stock-check]
  D -->|Support| E2[Support warehouse manager<br/>stock-check]
  E -->|in stock| F[Warehouse manager issues]
  E2 -->|in stock| F
  E -->|must buy| G[IT manager approves]
  E2 -->|must buy| G2[Support manager approves]
  G --> H{Amount > threshold?}
  G2 --> H
  H -->|yes| I[CTO approves]
  H -->|no| J[Procurement purchases]
  I --> J --> F
```

Note the v1 triage rule: expert **confirms or rejects with comment** — re-categorization is out of scope so assignment resolution stays deterministic (plan §6 Q2).

---

## 2. Where this phase sits

- **Depends on:** Phase 6 (linear engine), Phase 9 (graph rendering to see branches), Phase 2 (stock/catalog skeleton + seeded v1).
- **Unlocks:** Phase 14 receive/issue completes the buy path; Phase 11 editing operates on these v2 graphs.
- **Out of scope:** triage re-categorization, manual stock movements ledger (Phase 14 — stock admin adjust arrives here, movements history there), editing (Phase 11).

---

## 3. What you will build

1. **Publish v2 graphs** for the library workflows (full §1 flow above) as new immutable versions.
2. **Assign Org1 and Org2 different versions** to prove divergence in execution, not just on paper.
3. **Backend condition evaluation:** category + amount conditions over graph values; branch/skip StepInstances recorded.
4. **Expert stock-check action:** inbox `expert_review` shows live stock with **In-stock / Must-buy** buttons; outcome routes the graph.
5. **Stock admin UI:** adjust quantity with reason, per warehouse in active org (write command pattern from Phase 4).

---

## 4. UI test (exact script) — three scripted Org1 runs + one divergence check

1. **In-stock issue:** item available → expert marks in-stock → warehouse manager issues → fulfilled.
2. **Buy below threshold:** must-buy, amount ≤ threshold → CTO step **skipped** → procurement → issue path.
3. **Buy above threshold:** must-buy, amount > threshold → CTO approval blocks until decided. Repeat the must-buy run as a **Support** request → the **Support manager** approves the purchase (not the IT manager) → then the same threshold/CTO check.
4. Same item in Org2 follows Org2's version (e.g. extra approval visible in stepper/graph).

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Engine tests cover branch + skip + pinning under reassignment.
- [ ] Condition evaluation is backend-only (no threshold logic in frontend or LLM).
- [ ] Stock adjustments require a reason and are active-org scoped.
- [ ] Close the phase: tick Phase 10 in `README.md`, learning-log paragraph, commit naming Phase 10.

## 6. Comprehension check

<details>
<summary>1. Why do thresholds live in the graph instead of global settings?</summary>

Each version carries its own policy; editing a threshold publishes a version instead of silently changing every in-flight request (plan §5 invariant).
</details>

<details>
<summary>2. What does “skipped” preserve that deleting the step would lose?</summary>

The record that the branch was evaluated and not taken — history, audit, and stepper honesty.
</details>

## 7. Common pitfalls

- **Evaluating conditions in the UI:** backend-deterministic, always; the UI only displays outcomes.
- **Re-categorizing at triage:** v1 triage confirms/rejects only — changing category would break pinned assignment resolution.
- **Mutating published v1 graphs:** v2 is a new version; published graphs are immutable.

## 8. Next phase preview — Phase 11

Manual workflow editing + validation + publish, and assignment management via chat commands. See [`phase-11-workflow-editing-manual.md`](phase-11-workflow-editing-manual.md).
