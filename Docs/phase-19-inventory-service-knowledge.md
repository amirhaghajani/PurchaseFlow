# Phase 19 Knowledge — Inventory Extraction, Snapshot vs Reference, Timeouts, Manual Override

> **Purpose:** the background knowledge Phase 19 assumes. The *build instructions and UI test* live in [`phase-19-inventory-service.md`](phase-19-inventory-service.md); this file teaches the concepts behind them — extracting a *critical-path* module, snapshot-vs-reference on request lines, timeout-guarded sync calls, the flagged manual-override fallback, and stock events.
>
> Prerequisites: previous phase knowledge in [`phase-18-notification-service-knowledge.md`](phase-18-notification-service-knowledge.md) (extraction mechanics, idempotency, degradation drills). Read in order.

---

## 1. Same playbook, different criticality — sync/async mix

Phase 18 extracted notifications with **async events only**: a notification arriving late is annoying, not wrong. Inventory is different, and the difference decides the integration style (plan §3: `catalog/ … → inventory service Phase 19`).

| | Notifications (Phase 18) | Inventory (Phase 19) |
|---|---|---|
| Consumer need | “Tell me later” is fine | Expert stock-check needs the answer **now**, inside the step |
| Style | Events (async) | **Sync API with timeout** for checks + events for movements |
| If it is down | Bell degrades; flows continue silently | Check cannot answer → explicit manual-override path (§4) |
| Consistency need | Eventual is fine | The approve/issue decision needs current stock |

> **Sync vs async integration** — sync = the caller waits for an answer in the same request; async = the caller continues and reacts to events later. Match the style to whether a human decision is waiting on the answer.

## 2. Snapshot vs reference — what request lines keep, what they borrow

Two ways to relate a saved record to another system's data:

- **Reference** — store only an id (`item_id`); always look up the current truth through the owning service. Right for live questions (“how many laptops are in Warehouse A *right now*?”).
- **Snapshot** — copy the value at creation time (`item_name = "Laptop X"` on the request line). Right for history (“what did the requester ask for, as written then?”).

PurchaseFlow uses both, deliberately (plan §1: request lines carry item + qty; Phase 19 guide §1.2):

| Data | Kind | Why |
|---|---|---|
| Item **name** on the line | Snapshot at creation | History stays readable even if the catalog renames/deletes the item. The request's StepInstances pin the workflow version the same way (Phase 5/6) — snapshots freeze *what was asked* |
| Item id on the line | Opaque reference | Identifies the catalog entry without core reading its tables |
| **Quantity in stock**, movements | Live reference via port | “In stock?” is a question about *now*, answered only by the inventory service |

Rule of thumb: **display/history = snapshot; current-state questions = reference through the port.** Confusing them either freezes numbers that must stay live, or lets history silently rewrite itself when the catalog changes.

## 3. Sync API calls with timeouts — waiting, but bounded

The core's stock-check port now makes an HTTP call to the inventory service. Every network call needs a **timeout**:

> **Timeout** — a maximum wait. Expiry means “treat as failed”, not “wait forever”.

Design points that matter here:

- **Short and explicit.** The timeout is small (enough for a healthy local call, far below a human's patience) and lives in configuration, not scattered literals (Phase 1 knowledge §1.1 “no magic values”).
- **On timeout/failure, branch to the fallback (§4)** — never hang the expert's step, never guess a quantity.
- **Reads vs writes differ.** A stock-*check* is a read: retrying it is safe. Receive/issue are *writes*: they must carry an **idempotency key** (supplied by core, e.g. derived from the request/step) so a retried call after an ambiguous failure cannot double-receive stock. This is Phase 18's event-id lesson applied to HTTP.
- **No retry storms.** Bounded retries with backoff; a sick inventory service must not be DDoSed by its own caller.

## 4. Manual-override fallback — degradation you can audit

When the inventory service is unreachable, the Phase 10 `expert_review` step does not block (§1: inventory sits on the critical path, so its absence must have a *designed* answer, not a wall). The expert counts physically and records the result manually. This is the **manual override**:

- The step is recorded with `manual_override = true` plus the expert's counted result — visible in step history (guide §4 step 2 is the UI proof).
- It is an **audited degradation**: flagged, attributable (actor + reason live in the StepInstance outcome JSON, plan §1), and exceptional. The flag is the safety mechanism — overrides are reviewable precisely because they bypass the live count.
- On restart, normal checks resume and counts reconcile against the ledger (§5); an override does not silently rewrite movements.

This is graceful degradation from Phase 18 §6, hardened for a critical-path dependency: *work continues, risk is visible, nothing is silently guessed.*

## 5. Stock events and the movements ledger across a boundary

Phase 14 made inventory a **ledger**: every receive/issue is a movement row (warehouse, item, in/out, request ref, actor), stock = sum of movements, quantity never negative. After extraction, the ledger lives in the inventory service. The core reaches it two ways:

- **Sync API** for the questions a step waits on (§3): current quantity, receive, issue.
- **Stock events** for everything else: `stock.received.v1`, `stock.issued.v1`, `stock.adjusted.v1` (ids + correlation id only, Phase 17 style) so other consumers can react without polling.

Because the inventory service owns the tables, it publishes its own outbox events from the same transaction as each movement — the Phase 17 pattern, now inside the extracted service. Core keeps **zero inventory-table access**: no SQL joins, no shared models. Plan §5's tenancy invariant (`organization_id` scoping from Phase 2 knowledge §2) now applies *inside* the inventory service's own queries and API.

## 6. Own data, proven by grep — the audit that makes extraction real

Phase 19's done-when is checkable by machine: **core contains zero inventory-table access (port-only)**. In practice:

1. Core's stock port is the only place that knows the inventory service's address/contract.
2. Request lines store the item-name snapshot (§2); `item_id` appears only as an opaque reference passed back through the port.
3. **Grep-audit**: search core code (and migrations) for inventory table/model names (`stock`, `movements`, warehouse tables). Any hit outside the port adapter is a boundary leak to remove. This audit is the same discipline as Phase 3's “no component calls domain endpoints directly” frontend audit — a rule you can run `rg` on is a rule that stays true.

## 7. Restart consistency — counts after the outage

The guide's UI test ends with “restart → counts consistent”. Why should that hold?

- Movements are committed transactions in the inventory service; a restart loses nothing committed.
- Failed calls during the outage either never arrived (fall back to override, §4) or arrived ambiguously — which is why receive/issue carry idempotency keys (§3): the retry converges to one movement.
- Manual counts from overrides are *step outcomes*, not phantom movements; the ledger is only changed by receive/issue operations that actually executed. Reconciliation is therefore: ledger unchanged by the outage, overrides visible in history, normal checks live again.

```mermaid
flowchart LR
  CORE[Core: expert_review step] -->|stock-check via port,<br/>short timeout| INV[Inventory service<br/>own DB · ledger · API]
  INV -->|timeout / down| MO[Manual override<br/>flagged in step history]
  INV -->|stock events v1| K[Kafka]
  CORE -.->|request lines: name snapshot<br/>+ opaque item_id| SNAP[(Snapshot on line)]
```

### 7.1 Reconciliation, step by step

After a restart the guide demands “counts consistent” — prove it, don't eyeball it:

1. **Ledger first.** Sum movements per (warehouse, item) in the inventory service; that is stock.
2. **No phantom movements.** Overrides (§4) changed step outcomes, never the ledger;
   every receive/issue movement traces to exactly one executed port call (§3 idempotency keys).
3. **In-flight steps.** Any `expert_review` decided during the outage still carries its
   `manual_override` flag — visible for audit even though counts are now live again.
4. **Live checks resume.** A fresh stock-check through the port returns the ledger quantity;
   spot-check one warehouse against a physical count (the Phase 14 script's final assertion).

If step 1 and step 4 disagree, the bug is in the port/write path — not in the display layer.

### 7.2 The catalog admin path goes through the port too

Extraction covers *all* inventory surface, not just the expert's stock-check:

- Chat commands that list warehouses/items or adjust stock (Phases 2/10/14 paths) now
  execute as use-cases calling the inventory port — same ChatRouter confirmation/RBAC
  pipeline (plan §2), new transport.
- Tenancy travels with the call: the port request carries the server-derived active-org
  context (Phase 2 knowledge §2), and the inventory service re-scopes every query by it.
  Core never stamps `organization_id` onto inventory tables it no longer owns.
- The Phase 14 stock-admin UI therefore proves the port in both directions:
  reads (quantities/warehouses) and writes (adjustments with reasons → movements → events, §5).

If any admin path still reads inventory tables directly, the §6 grep-audit catches it —
which is why the audit runs over the whole core tree, not just the stock-check code.

## 8. Pitfalls expanded

- **Leftover direct table reads in core** → the boundary is cosmetic; Phase 22 cannot deploy inventory separately and catalog changes ripple into core. Fix: port-only + grep-audit (§6).
- **Unbounded waits** → inventory slow/down freezes the expert step and every caller behind it. Fix: configured short timeout that *branches* to the fallback (§3–§4), not a hung spinner.
- **Silent override** → a guessed/manual count indistinguishable from a live check. Fix: `manual_override` flag mandatory and shown in history (§4).
- **Retrying writes without idempotency keys** → a retry after an ambiguous timeout double-receives/double-issues; stock goes wrong invisibly. Fix: idempotency key on receive/issue (§3).
- **Snapshotting quantities instead of names** → lines store “5 in stock (as of Tuesday)” and the expert check reads stale truth. Fix: names snapshot, quantities live (§2).
- **Reference-only lines (no name snapshot)** → renaming/deleting a catalog item rewrites request history. Fix: snapshot at creation (§2).
- **Movement history trapped in core** → after extraction two ledgers disagree. Fix: inventory owns the ledger and publishes events (§5).

## 9. Glossary

| Term | One-line meaning |
|---|---|
| Critical path | Steps a human decision waits on; failures there need a designed fallback |
| Sync / async integration | Caller waits for an answer now / reacts to events later |
| Snapshot | Copy of a value frozen at creation time (item name on a request line) |
| Reference | Stored id used to ask the owning service for current truth |
| Opaque reference | An id the holder may pass around but must not interpret or join against |
| Timeout | Maximum wait for a call; expiry = treat as failure and branch |
| Idempotency key | Caller-supplied unique id making a retried write safe (one movement) |
| Manual override | Flagged fallback: expert's physical count replaces the live check |
| Stock event | Versioned ids-only event (`received/issued/adjusted.v1`) from inventory |
| Movements ledger | Append-only in/out history; stock quantity is derived from it (Phase 14) |
| Port-only access | Core reaches inventory exclusively through its port/API+events |
| Grep-audit | Machine check (`rg` for table names) proving no boundary leaks remain |

**Next step:** extract catalog/warehouses/stock into the compose service, wire the timeout + override port, and re-run the Phase 14 script plus the stop/restart drill in [`phase-19-inventory-service.md`](phase-19-inventory-service.md) §3–§5.
