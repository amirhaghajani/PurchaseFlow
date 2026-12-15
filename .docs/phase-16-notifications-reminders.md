# Phase 16 — Notifications + Pending-Step Reminders (Celery/Redis)

> **Goal in one sentence:** Step activations, decisions, and endings notify the right people exactly once (bell UI), and long-pending steps earn reminders on a schedule — safely, even if the worker restarts.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 16. Requires Phase 15 done (real identities to notify).
>
> **Knowledge companion:** background concepts for this phase — Celery broker/worker/beat/tasks, at-least-once delivery, exactly-one effect via unique keys/idempotency, per-org reminder thresholds, the email stub adapter behind a port, worker kill/restart safety — are taught in [`phase-16-notifications-reminders-knowledge.md`](phase-16-notifications-reminders-knowledge.md). Read it before scheduling the first reminder task.

---

## 1. Concepts you are learning in this phase

### 1.1 Event-driven notification with exactly-one delivery

Notifications fire on step activation/decision/end. Each step event gets a **unique key** so retries/restarts cannot duplicate: exactly one notification per event, enforced in data, tested by killing the worker mid-reminder.

### 1.2 Background scheduling (Celery beat)

Reminders for long-pending steps run on a beat schedule with **org-configurable thresholds**. Email is a stub adapter behind the same port pattern as the LLM provider (Phase 1/13 lesson reused).

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Unique idempotency key per step event | At-least-once delivery without duplicates | “Best effort” notify-once-by-luck |
| Thresholds per org | Orgs disagree about nagging; config beats code | Global hard-coded reminder hours |
| Stub email adapter | Notification channel is replaceable | SMTP code scattered in domain logic |

---

## 2. Where this phase sits

- **Depends on:** Phase 6 step events, Phase 14 lifecycle completion, Phase 15 accounts.
- **Unlocks:** Phase 18 extracts this module into its own Kafka-consuming service — the port/keys designed here make extraction boring.
- **Out of scope:** Kafka transport (Phase 17/18), real email delivery, push providers.

Module: `backend/app/notifications/` per plan §3; Redis/Celery in compose (Redis already present since Phase 1).

---

## 3. What you will build

1. **Notification records + bell UI:** created on step activation/decision/end; resolved when the step completes.
2. **Reminder scheduler:** Celery beat scans pending steps against per-org thresholds; short threshold → reminder arrives in tests.
3. **Email stub adapter** behind a notifications port.
4. **Duplicate suppression:** unique keys per step event; worker kill/restart mid-reminder produces no duplicates.

---

## 4. UI test (exact script)

1. Submit a request → manager notified (bell).
2. With a short threshold configured → reminder arrives while the step is pending.
3. Approve the step → its notifications resolve.
4. Kill/restart the worker mid-reminder → still no duplicates.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Duplicate-suppression test green (including worker restart).
- [ ] Exactly one notification per step event (unique keys verified in DB).
- [ ] Thresholds are per-org configurable; email goes through the stub adapter only.
- [ ] Close the phase: tick Phase 16 in `README.md`, learning-log paragraph, commit naming Phase 16.

## 6. Comprehension check

<details>
<summary>1. Why unique keys instead of “check before inserting”?</summary>

Check-then-insert races under retries/concurrency. A unique constraint makes exactly-once a database guarantee, not a timing hope.
</details>

<details>
<summary>2. Why design the channel as an adapter now?</summary>

Phase 18 moves delivery across a service boundary; a port today means extraction changes transport, not domain behavior.
</details>

## 7. Common pitfalls

- **Notifying inside the request transaction only:** worker failures must neither lose nor duplicate — lean on keys + retry-safe tasks.
- **Reminder scans without org scope:** thresholds and visibility are active-org data.
- **Real email in tests:** stub adapter in every automated path.

## 8. Next phase preview — Phase 17

Transactional outbox + Kafka producer (KRaft) — writes start emitting versioned events. See [`phase-17-outbox-kafka.md`](phase-17-outbox-kafka.md).
