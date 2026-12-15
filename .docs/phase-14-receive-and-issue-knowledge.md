# Phase 14 Knowledge — Stock as an Append-Only Movements Ledger, Receive & Issue

> **Purpose:** the background knowledge Phase 14 assumes. The *build instructions and UI test* live in [`phase-14-receive-and-issue.md`](phase-14-receive-and-issue.md); this file teaches the concepts behind them — inventory as an append-only movements ledger (never a bare counter), receive/issue transactions, the `stock ≥ 0` underflow invariant, movement audit fields, fulfilled-only-after-issue, and idempotency awareness.
>
> Prerequisites: previous phase knowledge in [`phase-13-real-llm-fallback-knowledge.md`](phase-13-real-llm-fallback-knowledge.md) (receive/issue are confirmed write commands through the same pipeline), plus [`phase-02-multi-org-foundation-knowledge.md`](phase-02-multi-org-foundation-knowledge.md) §1.2/§5 for warehouses, items, and tenancy scoping. Read in order.
---
## 1. Stock is a ledger, not a counter

**Ledger** = an append-only history of every change, in order. **Movement** = one ledger entry: goods arrived (in) or left (out) for a reason, at a time, by an actor. Phase 14's core modeling decision: current quantity is *derived and checked against* the ledger — it is never an independent number edited in place.

```text
Bare counter (forbidden):  stock.quantity = 7        ← "how?" has no answer
Ledger (required):         +10 received (req R-12, Ali, wh-1, Mon)
                           −3  issued   (req R-12, Sara, wh-1, Tue)   → current = 7, and you can prove it
```

| Question | Bare counter | Movements ledger |
|---|---|---|
| "Why is stock 7?" | shrug | every `+`/`−` with warehouse, item, actor, request ref |
| "Who received this? For which request?" | not stored | fields on every movement (§3) |
| Mistake correction | silent edit, history lost | a new compensating movement with its reason |
| Phase 19 extraction | nothing to publish | movements *are* the future event stream |

The plan's glossary (§1) defines v1 stock as *quantity-only* per (warehouse, item) — no pricing, no serial numbers. The ledger is how that simple quantity stays trustworthy.

### 1.1 Phase 10 admin adjust fits the same rule

Phase 10 already requires a reason for manual stock adjustments. Under §1, an adjustment is just another movement (direction in/out with `reason = admin_adjust`) — the rule is uniform: **no quantity change without a movement, and no movement without an actor and a reason/context.** Direct quantity edits are forbidden everywhere, including admin paths (guide pitfall).

## 2. The lifecycle — fulfilled means issued

The seeded flows (plan §1) end the buy path at `end purchase_requested` ("procurement notified"). Phase 14 appends the physical half of the story:

```mermaid
stateDiagram-v2
  [*] --> purchase_requested: notify procurement (Phase 10)
  purchase_requested --> received: Mark received (per line, stock +=)
  received --> fulfilled: Issue (per line, stock −=)
  fulfilled --> [*]
```

- **Receive** and **issue** are *separate confirmed commands* (Phase 4 write pattern: resolution → RBAC → confirmation card → execute → audit), with actors recorded — typically a procurement/warehouse actor receives, and issue goes to the requester/unit.
- **Fulfilled** is set only after the request's lines are *issued* — never at purchase time (guide pitfall "fulfilling at purchase"). Status must reflect physical reality: money spent ≠ goods in hand.
- Lines matter: a request with 3 lines is received/issued per line; the request flips to `fulfilled` when its lines are done, with each movement linked to that request.

### 2.1 Worked example — one request, three lines, two commands

Request R-12 (Org1, warehouse wh-1): line A ×10 monitors, line B ×4 keyboards, line C ×2 chairs. Stock before: A=0, B=0, C=5.

| Step | Command (confirmed) | Movements appended | Stock after | Request status |
|---|---|---|---|---|
| 1 | *Mark received* R-12 | `in` A×10, `in` B×4, `in` C×2 (actor: warehouse mgr) | A=10, B=4, C=7 | `received` |
| 2 | *Issue* R-12 | `out` A×10, `out` B×4, `out` C×2 (actor: warehouse mgr) | A=0, B=0, C=5 | `fulfilled` |

Note what did *not* happen: no status jump at purchase time, no quantity edit without a movement, and C's unrelated 5 units were untouched because movements are per (warehouse, item, request). If step 2 were attempted before step 1 on a fresh item (stock 0), §4 blocks it — goods must physically arrive before they can leave.

## 3. The movement record — audit fields

Every receive/issue appends one movement row. Its fields are the audit answer to "how much, when, why, by whom, for which request":

| Field | Meaning | PurchaseFlow tie-in |
|---|---|---|
| `organization_id` | Owning tenant — every movement is active-org scoped (Phase 2 knowledge §2) | Cross-org reads → 404; no implicit cross-org stock |
| `warehouse_id` + `item_id` | Where the change happened, what changed | Stock is always per (warehouse, item) (plan §1) |
| `direction` | `in` (receive/adjust+) or `out` (issue/adjust−) | Sign of the quantity change |
| `quantity` | Amount moved (positive; direction carries the sign) | Per-line quantities from the request |
| `request_id` (+ line ref) | The purchase request this movement serves | "Movements linked to the request" (UI test step 1) |
| `actor_person_id` | Who performed/committed the action | Audit trail; actor ≠ requester segregation still applies upstream |
| `created_at` | When the movement was recorded | Ordering for history views |
| `reason` | Context: `receive`, `issue`, `admin_adjust` (Phase 10) | Adjustments without reasons already forbidden |

Movements history is reachable through chat answers (a read intent returning the filtered ledger for the active org), rendering exactly these fields — the ledger is user-visible evidence, not internal bookkeeping.

## 4. Transactions and the underflow invariant

**Transaction (TX)** = a bundle of database writes that commits all-or-nothing (Phase 2 knowledge §3: session/unit of work). Receive and issue must be single transactions:

- **Receive TX:** append `in` movement(s) + update the derived quantity check — atomically. A failure midway leaves neither the movement nor the quantity change.
- **Issue TX:** *check available quantity*, append `out` movement(s), update quantity — atomically. The check and the write must not be separable by another concurrent issue (two warehouse managers issuing the last 3 units at once must not both succeed). In practice: the availability check runs inside the same TX (with locking/serialization as your ORM provides), so `stock ≥ 0` is a database-enforced outcome, not a hope.

**Invariant** = a rule that must always hold (Phase 1 knowledge DDD §2.2). Here: **`quantity ≥ 0` for every (warehouse, item)**. Underflow (issuing more than exists) is *blocked with a clear message and no movement written* — never clamped to zero (the guide's comprehension Q2: clamping hides data errors; blocking forces the physical truth — receive first, or correct the request — to surface).

### 4.1 Why the check must live inside the issue TX — the race

Stock of item A is 3. Two warehouse managers confirm issues of 3 simultaneously:

| Time | Manager 1 (TX-A) | Manager 2 (TX-B) | If check is *outside* TX |
|---|---|---|---|
| t1 | reads stock = 3 ✓ enough | reads stock = 3 ✓ enough | both pass the check |
| t2 | appends `out` ×3, commits → stock 0 | appends `out` ×3, commits → stock **−3** | invariant broken |

With the availability check *inside* each TX (row locked/serialized until commit), TX-B's check runs after TX-A commits, sees 0, and is blocked with the underflow message. Same-user double-clicks never reach this (confirmation executes once, §5), but *different* actors are exactly why the check belongs to the transaction, not the form.

## 5. Idempotency awareness — doing the same action twice must not double it

**Idempotent** = applying an operation once or many times has the same effect as applying it once. Receive/issue commands are *confirm-executed write commands*, and real users double-click, resubmit forms, or retry after a network hiccup. Without protection:

- Double-confirmed *receive* → stock inflated by phantom goods.
- Double-confirmed *issue* → stock drained twice, possibly tripping underflow on a legitimate later issue.

Phase 14's awareness level (the full unique-key discipline is taught in Phase 16):

- Tie each movement to its source action (request line + action kind) so a repeated execution of the *same* receive/issue can be recognized and refused/no-opped instead of appending a second movement.
- The confirmation card is single-use in spirit: after Confirm executes, re-confirming the same card must not execute again — server-side, not just by disabling a button (frontend disabling is UX; the server is the boundary, Phase 4 rule).
- Tests should include the double-submit attempt alongside the over-issue attempt, because both are "the same action twice" bugs in different clothes.

### 5.1 The shape of protection — tie the movement to its source action

A practical Phase 14 shape: derive an idempotency key from the source — `(request_id, line_id, action)` with action ∈ {`receive`, `issue`} — and enforce its uniqueness (a unique column/constraint on the movement, or a lookup inside the same TX). Walk the double-click:

1. First Confirm executes: TX appends movement with key `(R-12, line-A, issue)`, commits.
2. Second Confirm (double-click, retried request) executes: same key already exists → refused/no-op with a clear "already issued" outcome.
3. Stock moved exactly once; the user sees a coherent answer instead of corrupt stock.

This is deliberately the *awareness* level: the same key discipline returns, generalized, in Phase 16 (notifications) and Phase 17 (outbox consumers). Learn the pattern once, recognize it everywhere.

## 6. Reading stock back — derived quantity, ledger truth

Current quantity per (warehouse, item) answers operational questions ("can expert review say in_stock?"), while the ledger answers audit questions ("why?"). Keep them consistent by construction:

- Derive: `current = Σ(in) − Σ(out)` over the movement history (plus any opening-balance movement from seeding).
- Check: the stored/derived quantity used by stock-checks must never disagree with the ledger; §4's TX discipline is what keeps them in lockstep.
- Present: stock views (Phase 10) show quantity; movements history (this phase) shows the proof. Same org scope, same warehouse/item keys.

### 6.1 Derivation as a query — the ledger is the source of truth

```sql
-- current quantity for one (warehouse, item), from the ledger alone
SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN quantity
                         ELSE -quantity END), 0) AS current_qty
FROM stock_movements
WHERE organization_id = :active_org AND warehouse_id = :wh AND item_id = :item;
```

Read this as the contract: any stored `quantity` column you keep for fast stock-checks is a *cache* of this sum, kept honest by §4's transactions — never an independent truth. When the two ever disagree, the ledger wins and the discrepancy itself is a bug to investigate (it means some path edited a counter without a movement, the exact pitfall §1 forbids). Seeded opening stock enters as ordinary `in` movements (reason `opening_balance`/`receive`), so even day-one quantities are ledger-derivable.

## 7. What this unlocks — Phase 19 inventory extraction

Plan §3 marks `catalog/` (items, warehouses, stock) for extraction into an inventory service in Phase 19. An append-only ledger makes that extraction mechanical: movements become the service's events/API history, and the monolith's stock-check calls a port instead of reading tables. Had stock been a bare counter, extraction would first require archaeology. ("Movements become events" is the guide's unlock note — the ledger *is* the event history, waiting for a transport.)

## 8. Pitfalls expanded

- **Editing a bare counter** → unauditable stock; "why is stock 7?" unanswerable. Every change appends a movement (§1, §3).
- **Fulfilling at purchase** → status claims goods delivered when only money moved. `fulfilled` only after issue (§2).
- **Clamping underflow to zero** → hides receive/issue errors; later checks read corrupted truth. Block, message, no movement (§4).
- **Check-then-write in separate transactions** → concurrent issues oversell the last units. Availability check inside the issue TX (§4).
- **Admin adjustments without movements/reasons** → the Phase 10 reason rule exists precisely to prevent silent edits; adjustments are movements too (§1.1).
- **Cross-warehouse/cross-org shortcuts** → a movement names its warehouse and org; no implicit transfers, no cross-org reads (§3). Transfers would be paired out/in movements — out of scope here.
- **Double-submit double-counts** → double-clicked Confirm appends twice. Recognize repeated execution server-side (§5).

## 9. Glossary

| Term | One-line meaning |
|---|---|
| Movement | One append-only ledger entry: goods in/out with actor, org, warehouse, item, request ref |
| Ledger | The ordered movement history from which current quantity derives — never an edited counter |
| Invariant `stock ≥ 0` | Quantity per (warehouse, item) can never go negative; underflow is blocked |
| Receive | Confirmed `in` movement per request line after purchase; proved goods arrived |
| Issue | Confirmed `out` movement per line to requester/unit; the only path to `fulfilled` |
| Fulfilled | Request status set only after its lines are issued (plan §1 lifecycle) |
| Transaction (TX) | All-or-nothing write bundle: movement + quantity check commit together |
| Idempotency | Re-running the same action (double-click/retry) has the same effect as running it once |
| Admin adjust | Manual quantity correction (Phase 10) — a movement with reason, never a silent edit |

**Next step:** the hands-on sequence — Mark received, Issue, movements history, fulfillment rule, over-issue test — is in [`phase-14-receive-and-issue.md`](phase-14-receive-and-issue.md) §3–§5.
