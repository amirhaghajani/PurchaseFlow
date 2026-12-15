# Phase 18 Knowledge — Service Extraction, Idempotent Consumers, DLQ, Graceful Degradation

> **Purpose:** the background knowledge Phase 18 assumes. The *build instructions and UI test* live in [`phase-18-notification-service.md`](phase-18-notification-service.md); this file teaches the concepts behind them — how a module moves behind an API and events, how an idempotent Kafka consumer works, what a dead-letter queue (DLQ) and redrive are, and why the bell degrades instead of blocking.
>
> Prerequisites: previous phase knowledge in [`phase-17-outbox-kafka-knowledge.md`](phase-17-outbox-kafka-knowledge.md) (transactional outbox, at-least-once relay, versioned ids-only events). Read in order.

---

## 1. Service extraction — moving a module, not rewriting it

**Service extraction** means taking one bounded context that already runs inside the modular monolith (Phase 1 knowledge §2.1) and giving it its own process, its own database tables, and its own deployment — while its *behavior* stays the same.

What changes and what must not change:

| Aspect | Before (Phase 16 module) | After (Phase 18 service) | Must stay identical |
|---|---|---|---|
| Location | `backend/app/notifications/` inside core | Own compose service + own container | Notification behavior (bell, reminders, resolve-on-decision) |
| Data | Core tables | Tables owned only by the notification service | Exactly one notification per step event |
| Trigger | In-process call / Celery task | Kafka events from the Phase 17 outbox | The Phase 16 UI script result |
| Read path | Core queries its own tables | Core calls the service API (port only) | Bell/list answers the UI sees |

The plan (§3) marks this exact extraction point: `notifications/ … → service Phase 18`. Phase 19 reuses the same playbook for inventory.

## 2. Extraction mechanics — ports, own data, no shared tables

Phase 1 knowledge (§3, §10.2) taught **ports and adapters**: application code depends on an interface, infrastructure implements it. Extraction is that habit applied at process scale:

1. **Keep the behavior contract.** The bell/list use-cases from Phase 16 (“list my notifications”, “a step activation creates one notification for each eligible person”) become HTTP API operations of the new service. The contract is the *behavior*, not the Python function signature.
2. **Swap the adapter.** Inside core, the old in-process adapter is replaced by an HTTP adapter that calls the notification service. Core code above the port does not change.
3. **Give the service its own data.** Its notification tables move with it. Core must hold **no** notification-table access — the guide's verification checklist makes this explicit, and it is the only way the boundary is real. A shared database with two services reading each other's tables is a monolith with extra network hops.
4. **Events replace internal calls for writes.** When a step is activated, core no longer “calls notifications”. It writes domain rows + outbox rows in one transaction (Phase 17), the relay publishes the event, and the notification service reacts. Core ends up depending on the notification service only for *reads* (the bell).

```mermaid
flowchart LR
  CORE[Core monolith<br/>requests · workflow · command_engine] -->|outbox relay, Phase 17| K[Kafka]
  K -->|step / request events| NS[Notification service<br/>own DB · consumer · API]
  CORE -->|bell/list API call via port| NS
  UI[Browser bell] --> CORE
```

## 3. Strangler-style cutover — switch paths one at a time

**Strangler-style cutover** (named after the strangler fig plant that slowly replaces a tree) means: build the new path in parallel, move traffic to it in small steps, and delete the old path only when the new one is proven. For this project the steps are:

1. **Build dark.** The notification service runs and consumes events, but nothing reads from it yet. Compare: does it create the same notifications the Phase 16 module would?
2. **Switch the read path.** The bell/list port now calls the service API. If something is wrong, you flip the adapter back — the old tables are still there.
3. **Switch the write path.** Stop the old in-process creation; Kafka events are now the only trigger. (Phase 17 already put the events on Kafka, so this is mostly a configuration/adapter flip.)
4. **Prove, then delete.** Re-run the Phase 16 script unchanged. Only after it passes identically do you remove the core module and its tables.

Each step is reversible until step 4. That reversibility is the point: an extraction you cannot undo halfway is a rewrite wearing a disguise.

## 4. Idempotent Kafka consumer — by event id

Kafka delivers messages **at-least-once**: a message may be delivered twice (consumer crashes after processing but before recording progress; a rebalance replays records). “Exactly once” end-to-end delivery does not exist across two systems (see Phase 17 knowledge). So the consumer must be **idempotent**:

> **Idempotency** — applying the same input twice has the same effect as applying it once.

Phase 16 already built the core mechanism: a **unique key per step event**, so exactly one notification exists per event in the data. Phase 18 reuses it at the consumer boundary, keyed by the **event id** from the Kafka record:

1. Consumer receives an event with id `evt_…`.
2. In **one transaction**: insert the notification row *and* a processed-event marker row (`event_id`, unique constraint). If the marker already exists, the insert fails — that is the duplicate, and the consumer rolls back its notification insert and simply continues.
3. Only after that transaction commits does the consumer record its progress (commit the Kafka offset — its position in the topic). Crash before the offset commit → the event is redelivered → step 2 detects the duplicate. Crash after → no redelivery. Either way: one notification.

The unique constraint in the database is the guarantee; “check first, then insert” in code is a race between two consumers (Phase 16 comprehension check 1). The shape to remember:

| Failure moment | What happens next | Duplicates? |
|---|---|---|
| Crash before committing notification + marker | Event redelivered; insert succeeds once | No |
| Crash after commit, before offset commit | Event redelivered; unique-key conflict → skip | No |
| Relay republishes after restart | Same event id arrives again → skipped | No |

## 5. DLQ + redrive — when a message can never succeed

Some messages fail for a reason retrying cannot fix: a malformed payload, an event version the consumer does not understand, a referenced entity that will never exist. Retrying forever would block everything behind it in the partition. The standard answer is a **dead-letter queue (DLQ)**:

> **DLQ (dead-letter queue/topic)** — a separate destination for messages that failed processing after the agreed retries, kept for inspection and later repair instead of being dropped or blocking the main flow.

Rules for this service:

- **Bounded retries first.** Transient failures (database briefly unavailable) are retried a few times with backoff (increasing waits). Only then does a message go to the DLQ.
- **Nothing vanishes.** Every consume-failure path ends in exactly one place: processed, retried, or DLQ with the original event id and the failure reason recorded.
- **Redrive is a documented procedure, not heroics.** **Redrive** = fixing the cause (deploy the consumer version that understands `.v1` events, backfill the missing reference), then republishing the DLQ message to the main topic so normal idempotent processing handles it. The runbook lists the exact steps: inspect DLQ → identify cause → fix → republish → verify no duplicates (idempotency makes this safe).

## 6. Graceful degradation — the bell may fail, approvals may not

**Graceful degradation** means: when a supporting component fails, the system keeps its core promises and only loses the supporting feature, visibly. Phase 1 knowledge (§2.1) already classified notifications as *supporting* and workflow/requests as *core* — approval is the core promise of PurchaseFlow.

Concretely, with the notification service stopped:

- Submit, approve, reject, and issue all still work. Core writes events to the outbox; they wait safely in Kafka for the service to return.
- The bell/list API call from core uses a **short timeout** and, on failure, returns/raises a “degraded” state — never an unbounded wait, and never a fake “you have no notifications” (silence and failure must look different in the UI; guide §4 step 2 requires a visible degraded bell).
- Nobody's step is blocked because a reminder cannot be sent. The done-when criterion is exactly this: *full lifecycle works with the service down (drill logged)*.

The general rule: **a caller must decide in advance what “downstream down” means for each dependency** — core flows block on nothing the notification service owns.

## 7. Backfill on restart — why nothing is lost and nothing duplicates

**Backfill** = processing the backlog of events that accumulated while the consumer was down. Two stores make this safe in this project:

1. The **outbox** (Phase 17): writes made while the notification service is down still commit domain + event rows in core.
2. **Kafka retention**: published events stay in the topic for a retention window. The consumer's offset simply has not advanced, so on restart it resumes from the old offset and processes the backlog in order.

Because processing is idempotent by event id (§4), replaying a backlog is safe even if part of it was already processed before the crash — those records are skipped by the unique key. The drill in the guide proves all three properties at once: down → flows continue → restart → backfill with **no duplicates**.

Limits to know about: backfill only reaches as far back as Kafka retention keeps events, and a very long outage means a long, visible replay. Both are operational facts to write in the runbook, not surprises.

### 7.1 The reminder scheduler moves too

Phase 16 added Celery-beat reminders (org-configurable thresholds for long-pending steps) inside the old module.
After extraction that scheduler belongs to the notification service, not core:

- The **beat schedule** (periodic scan) runs in the notification service's worker.
- The scan needs “which steps are still pending, and each org's threshold?” — answered from
  step events (activation/decision from Phase 17) plus threshold config the service owns,
  *not* from core querying notification tables (the §2 boundary works both directions).
- Reminder creation reuses the same unique-key idempotency: a reminder per (step event, threshold
  breach) — replays during backfill (§7) must not re-nag.
- If the deployment keeps Celery/Redis, both move with the service image/env (§2 swap-adapter step);
  core keeps no Celery notification tasks behind the port.

Rule: **own the data, own the timers that act on it.** A scheduler left in core would need
core-side notification writes — quietly un-extracting the service.

## 8. Pitfalls expanded

- **Shared-table sneaking back** → core reads notification rows directly “just for the bell”. Mechanism: the boundary becomes fiction, Phase 22 cannot deploy the service separately, and every later change ships two services for one behavior. Fix: port/API only (§2); grep-audit core for notification table names.
- **“Exactly once” consumer claims** → committing the Kafka offset *before* the database transaction. Mechanism: crash between the two loses the notification forever. Fix: offset commit after the TX (§4); at-least-once + dedupe is the honest design.
- **Check-then-insert dedupe** → two consumers pass the check simultaneously and both insert. Fix: unique constraint on `event_id` doing the rejecting (§4).
- **Infinite retry on a poison message** → one bad event blocks its partition and the bell silently stops. Fix: bounded retries → DLQ → documented redrive (§5).
- **Degraded bell shown as “no notifications”** → users (and the UI test) cannot tell “healthy and empty” from “broken”. Fix: distinct degraded state with short timeouts (§6).
- **Cutover without the unchanged-script proof** → silent behavior change rides along with the move. Fix: Phase 16 script re-run is the gate (§3); if it differs, the port was not honest.
- **Skipping the down-drill** → “works when up” is the only statement proved. Fix: the stop/restart drill is a deliverable, logged in the runbook (guide §2).

## 9. Glossary

| Term | One-line meaning |
|---|---|
| Service extraction | Moving one bounded context to its own process + data, behavior unchanged |
| Own data | Tables only the owning service may read/write; others use its API/events |
| Strangler cutover | Parallel build → flip read path → flip write path → prove → delete old |
| Idempotent consumer | Reprocessing the same event id has no extra effect (unique-key enforced) |
| Event id | Stable unique id of a Kafka event; the dedupe key |
| Offset | Consumer's recorded position in a Kafka topic; commit after processing TX |
| At-least-once | Delivery guarantee: may duplicate, never (by itself) loses |
| DLQ | Dead-letter queue/topic holding messages that failed after bounded retries |
| Redrive | Republish a DLQ message to the main topic after fixing the cause |
| Poison message | A message that can never succeed as-is (bad payload/version/reference) |
| Graceful degradation | Core flows keep working; the supporting feature fails visibly |
| Backfill | Replay of accumulated events after restart, made safe by idempotency |
| Behavior contract | The externally visible behavior (Phase 16 script) extraction must preserve |

**Next step:** build the service, consumer, DLQ, and degradation into the compose stack and run the identical Phase 16 script plus the stop/restart drill in [`phase-18-notification-service.md`](phase-18-notification-service.md) §3–§5.
