# Phase 16 Knowledge — Celery Tasks, At-Least-Once Delivery, Exactly-One Effect, Reminders

> **Purpose:** the background knowledge Phase 16 assumes. The *build instructions and UI test* live in [`phase-16-notifications-reminders.md`](phase-16-notifications-reminders.md); this file teaches the concepts behind them — Celery broker/worker/beat, at-least-once delivery, exactly-one *effect* via unique keys/idempotency, per-org reminder thresholds, the email stub adapter behind a port, and worker kill/restart safety.
>
> Prerequisites: previous phase knowledge in [`phase-15-real-auth-knowledge.md`](phase-15-real-auth-knowledge.md) (real identities to notify), plus Phase 6 step events (activation/decision/end) and the Phase 1 port/adapter pattern. Read in order.
---
## 1. Why notifications are background work

A **step event** is something the workflow engine already produces: a `StepInstance` was *activated* (pending for an eligible person), *decided* (approved/rejected), or the step *ended*. Phase 16 turns each event into a **notification** — a record shown in the bell UI to the right people, resolved when the step completes.

This work is **background work**: it must not block, slow, or fail the request transaction that caused it. Sending/announcing "your manager was notified" inside the submit HTTP request would couple user-visible latency and success to a side effect. Instead, the submit commits, and background processes do the notifying — which raises the reliability questions this phase answers: *what if the worker dies mid-task?* (§3, §7).

```mermaid
flowchart LR
  E[Step event<br/>activated / decided / ended] --> N[Notification record<br/>unique key §4]
  N --> B[Bell UI<br/>resolved on completion]
  BEAT[Celery beat §5] -->|pending too long?| N
```

## 2. Celery in one pass — broker, worker, beat, task

**Celery** is a background job system with four moving parts (Redis already runs in Compose since Phase 1 — plan §3):

| Part | Job | PurchaseFlow use |
|---|---|---|
| **Broker** (Redis) | The queue: stores task messages until a worker takes them (Redis list/stream) | Tasks survive backend restarts; decoupling point between web process and workers |
| **Task** | A named unit of background work (`send_reminder(step_id)`) | "Create notification for this step event", "scan pending steps" |
| **Worker** | A process that pulls tasks from the broker and executes them | Runs notification creation / email-stub calls off the request path |
| **Beat** | The scheduler: enqueues tasks on a timetable | Periodic pending-step scans (§5) — a cron-like clock inside Celery |

```mermaid
flowchart LR
  API[Backend request<br/>step activates] -->|enqueue task| R[(Redis broker)]
  BEAT[Celery beat<br/>every N seconds] -->|enqueue scan| R
  R --> W[Celery worker<br/>executes task]
  W --> DB[(PostgreSQL<br/>notifications)]
  W --> EM[Email stub adapter §6]
```

Flow: code *enqueues* a task (a small message: task name + arguments) and returns immediately; a worker later *executes* it. The broker's durability is what lets a backend restart or a worker restart lose nothing — messages wait in Redis.

### 2.1 Enqueue ≠ execute — and keep task arguments tiny

Two consequences to internalize early:

- **Enqueueing is fast and durable; executing is unbounded-latency background work.** The submit request returns after the broker accepts the message — notification visibility (bell freshness) is therefore *eventually*, within worker pickup time. Design UI copy/tests accordingly ("arrives", not "instantly in the same response").
- **Arguments are ids only** (`step_event_id`, `person_id`), never whole objects/payloads: the worker re-reads current state from PostgreSQL when it runs. Payloads go stale between enqueue and execution (the step may already be decided — §5 resolution), and small messages keep the broker queue cheap and serialization trivial.

## 3. At-least-once delivery — tasks may run twice

**At-least-once delivery** = the broker guarantees a task is delivered *at least once*, possibly more. Why "possibly more"? Because a worker can die *after* doing the work but *before* telling the broker "done" — the broker, seeing no acknowledgement, redelivers the task to another (or the same, restarted) worker. Network hiccups and worker kills (UI test step 4!) create the same ambiguity.

This is not a bug to eliminate; it is the honest contract. Exactly-once *delivery* over an unreliable network is impossible in general. The engineering answer is §4: accept at-least-once delivery, engineer exactly-one *effect*.

## 4. Exactly-one effect — unique keys & idempotency

**Idempotency** here = running the task twice has the same effect as running it once. The mechanism: give every notification a **unique key derived from its source step event** (event id + notification kind/recipient), enforced by a **unique constraint in the database**:

```text
unique_key = step_event_id + ":" + kind + ":" + recipient_person_id
step-activated:evt-91:manager-notify:person-7   ← first insert wins
step-decided:evt-104:requester-notify:person-3  ← retry hits constraint → no-op
```

Why a database constraint and not "check before inserting" (guide comprehension Q1)? Check-then-insert **races**: two workers (or a retry overlapping the original) both pass the check, then both insert. A unique constraint makes exactly-once a *database guarantee*, independent of timing — the second insert simply fails/no-ops, whoever it is.

| Step event | Notification(s) | Unique key source |
|---|---|---|
| Step activated | Eligible pending person(s) notified (bell) | `(event_id, kind, recipient)` |
| Step decided | Requester (and/or next-step people) notified | `(event_id, kind, recipient)` |
| Step ended/completed | Resolution of open notifications | Keyed resolution, not a new duplicate |
| Reminder fired (§5) | Pending person reminded once per cycle | `(step_id, reminder_cycle/threshold-window, recipient)` |

Done-when tie-in: "exactly one notification per step event (unique keys verified in DB)" — the constraint *is* the proof, and §7's kill test proves it survives reality.

### 4.1 The race, concretely — why the constraint, not the check

| Time | Worker A (first delivery) | Worker B (redelivery racing A) | Outcome with check-then-insert | Outcome with unique constraint |
|---|---|---|---|---|
| t1 | SELECT … key exists? No | SELECT … key exists? No | both proceed | both try INSERT |
| t2 | INSERT, commit | INSERT, commit | **two notifications** | second INSERT violates constraint → no-op |

The check-then-insert column is the bug shape; the constraint column is the fix. Note the constraint also protects the boring cases (beat scan + event task firing together, §5) without any coordination code between them.

## 5. Reminders — beat scans with per-org thresholds

A **threshold** = "pending longer than X counts as overdue." Phase 16's reminder design:

- **Beat** enqueues a periodic scan task (e.g. every minute in tests, longer in real use).
- The scan finds `pending` steps whose age exceeds the **active org's configured threshold**. Thresholds are *per-org data*, not global constants: orgs disagree about nagging, so config beats code (guide table). Reminder scans must stay org-scoped — thresholds and visibility are active-org data (guide pitfall).
- Each firing creates a reminder notification keyed as in §4 (step + cycle + recipient), so a scan retry cannot duplicate this cycle's reminder, while a later legitimate cycle (still pending, threshold window passed again) can still fire.
- **Resolution:** when the step is approved/decided, its open notifications (including reminders) resolve — the bell clears because the work is done. A scan racing a decision must respect completion: resolved/completed steps never get new reminders.

UI-test shape: set a *short* threshold → reminder arrives while pending → approve → notifications resolve.

### 5.1 Where thresholds live, and what one scan does

Store the threshold as **per-org configuration data** alongside the org (e.g. `reminder_threshold_hours` on the organization/settings row), never as a code constant — changing nagging policy is then a data/admin act, not a deploy:

| Org | Threshold example | Effect |
|---|---|---|
| Org1 (Nikan) | 48h | Pending steps older than 2 days get reminded |
| Org2 (Pars) | 4h (test/demo) | Short threshold makes UI-test step 2 observable in seconds |

One beat scan then does exactly four things, per org: (1) read that org's threshold; (2) select its `pending` steps older than the threshold; (3) enqueue/fire a reminder per eligible person, keyed per §4 cycle; (4) skip anything already decided/completed, however old. Steps for different orgs never mix — org scope first, age second — which is the guide's "reminder scans without org scope" pitfall answered structurally.

## 6. Email stub adapter behind a port

The channel is an **adapter behind a port** (Phase 1/13 pattern reused, plan §3 `notifications/`):

- **Port** = "deliver this notification to this person via channel X" (interface defined by the notifications use-cases).
- **Stub adapter** = a fake implementation that records/logs messages instead of sending real email. Every automated test path uses the stub (guide pitfall "real email in tests").
- **Real SMTP adapter later** = swap the implementation; domain logic untouched. Phase 18 moves delivery across a service boundary — a port today means extraction changes transport, not behavior (guide comprehension Q2).

## 7. Worker kill/restart mid-task — the scenario to internalize

Walk the failure the UI test performs (kill/restart worker mid-reminder):

1. Worker picks up `send_reminder(evt-91-cycle-1)`, executes, inserts notification (or is about to).
2. **Kill** — worker dies before acknowledging the task to Redis.
3. Broker sees missing ack → **redelivers** the task (at-least-once, §3).
4. Restarted worker runs the same task: insert hits the **unique key** (§4) → no-op. Exactly one notification exists.
5. If the kill happened *before* the insert: redelivery simply does the work once. Either way: no loss, no duplicate — "exactly one effect," proven by test.

Design corollaries: tasks must be **retry-safe** (safe to run twice — §4) and small (arguments = ids, not payloads; the worker re-reads current state). Notification creation leaning on keys + retry-safe tasks is precisely what the guide's pitfall demands instead of "notify inside the request transaction only."

## 8. Pitfalls expanded

- **"Check if exists, then insert" without a constraint** → races under retries/concurrency create duplicates. Unique key in the DB is the guarantee (§4).
- **Assuming exactly-once delivery** → design breaks the first time a worker dies mid-task. At-least-once is the contract; idempotency is the answer (§3, §7).
- **Global hard-coded reminder hours** → orgs can't configure nagging; every change is a deploy. Per-org thresholds (§5).
- **Reminder scans without org scope** → leaks/duplicates across tenants; thresholds are active-org data (§5).
- **Real email in tests / SMTP in domain logic** → flaky tests, unreplaceable channel. Stub adapter behind the port (§6).
- **Blocking notify inside the request TX** → worker failure loses or duplicates notifications and slows users. Enqueue + retry-safe tasks (§1, §7).
- **Forgetting resolution** → stale bell entries after approval. Notifications resolve when the step completes (§5).

## 9. Glossary

| Term | One-line meaning |
|---|---|
| Step event | Activation/decision/end of a `StepInstance` — the trigger for notifications |
| Notification | Bell record for a person about a step event; open → resolved on completion |
| Celery task / worker / beat | Background work unit / process executing tasks / timetable scheduler |
| Broker (Redis) | Durable queue holding task messages between enqueue and execution |
| At-least-once delivery | Task may be delivered/executed more than once (retry after worker death) |
| Exactly-one effect | Repeated execution still produces one logical outcome, via unique keys |
| Unique key / constraint | DB-enforced `(event, kind, recipient)` uniqueness — the duplicate-proof |
| Idempotency | Running an operation twice equals running it once |
| Threshold | Per-org "pending longer than X is overdue" config driving reminders |
| Email stub adapter | Fake delivery implementation behind the notifications port (tests, demos) |
| Redelivery | Broker re-sends an unacknowledged task after worker kill/restart |

**Next step:** the hands-on sequence — notification records + bell, beat reminder scans, email stub, duplicate-suppression kill test — is in [`phase-16-notifications-reminders.md`](phase-16-notifications-reminders.md) §3–§5.
