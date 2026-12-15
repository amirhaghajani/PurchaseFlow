# Phase 14 — Close the Loop: Receive + Issue Goods, Stock Movements Ledger

> **Goal in one sentence:** Purchased goods are marked received (stock up), issued against the request (stock down, never below zero), and every movement is ledgered — a request is fulfilled only after issue.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 14. Requires Phases 10 and 13 done (buy path must exist end-to-end).
>
> **Knowledge companion:** background concepts for this phase — inventory as an append-only movements ledger, receive/issue transactions, the `stock ≥ 0` underflow invariant, movement audit fields, fulfilled-only-after-issue, idempotency awareness — are taught in [`phase-14-receive-and-issue-knowledge.md`](phase-14-receive-and-issue-knowledge.md). Read it before building the Mark received command.

---

## 1. Concepts you are learning in this phase

### 1.1 Inventory-as-movements

Stock is never a bare counter edited in place: *Mark received* (+, per line) and *issue* (−, underflow blocked) append **movements** (warehouse, item, in/out, request ref, actor — active org). Current quantity is derived/checked against the ledger, and the `stock ≥ 0` invariant is testable via UI + API.

### 1.2 Fulfilled means issued

The Phase 10 buy path ends at “purchase requested”. This phase closes it: receive → stock up → issue → stock down → **fulfilled**. Procurement notification, receiving, and issuing are separate confirmed commands with actors recorded.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Append-only movements | Audit “why is stock 7?” has an answer | Direct quantity edits without reason/history (Phase 10 admin adjust keeps its reason requirement) |
| Underflow blocked | Overselling stock corrupts every later check | Negative stock “to be fixed later” |
| Fulfilled only after issue | Status reflects physical reality | Closing requests at purchase time |

---

## 2. Where this phase sits

- **Depends on:** Phase 10 stock-check/buy path, Phase 2 catalog/warehouses, Phase 4 confirmation pattern.
- **Unlocks:** Phase 19 inventory extraction (movements become events/API stock), Phase 21 load scenarios on submit/issue paths.
- **Out of scope:** multi-warehouse transfers, pricing/valuation, serial numbers — quantity-only v1 (plan §1).

---

## 3. What you will build

1. **Mark received** command: per-line receive against the purchased request (procurement/warehouse actor), stock +=.
2. **Issue command:** per-line issue to the requester/unit, stock −= with underflow blocked.
3. **Movements history:** warehouse, item, in/out, request reference, actor — active-org scoped, reachable via chat answers.
4. **Fulfillment rule:** request → `fulfilled` only after its lines are issued.

---

## 4. UI test (exact script)

1. Full buy-path in Org1 → *Mark received* → stock up → *Issue* → stock down, request fulfilled, movements linked to the request.
2. Attempt to over-issue (more than stock) → blocked with a clear message; stock unchanged.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] `stock ≥ 0` invariant tested via UI + API (including the over-issue attempt).
- [ ] Every receive/issue creates a movement with actor + request ref; fulfilled only post-issue.
- [ ] All operations active-org scoped and confirmed per the write-command pattern.
- [ ] Close the phase: tick Phase 14 in `README.md`, learning-log paragraph, commit naming Phase 14.

## 6. Comprehension check

<details>
<summary>1. Why a ledger instead of adjusting quantities?</summary>

Quantities answer “how much”; movements answer “how much, when, why, by whom, for which request”. Audits and Phase 19 extraction both need the history.
</details>

<details>
<summary>2. Why block underflow instead of clamping to zero?</summary>

Clamping hides data errors. Blocking forces the physical truth (receive first, or correct the request) to surface.
</details>

## 7. Common pitfalls

- **Fulfilling at purchase:** status must reflect issue, not procurement intent.
- **Stock edits without movements:** even admin adjustments (Phase 10) carry reasons; receive/issue always ledger.
- **Cross-warehouse/cross-org shortcuts:** movements name their warehouse and org; no implicit transfers.

## 8. Next phase preview — Phase 15

Real authentication: Account↔Person login, JWT, `platform_admin`, server-side RBAC everywhere. See [`phase-15-real-auth.md`](phase-15-real-auth.md).
