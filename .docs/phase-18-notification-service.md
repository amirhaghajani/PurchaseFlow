# Phase 18 — Extract Notification Service

> **Goal in one sentence:** The Phase 16 notifications module becomes its own compose service consuming Kafka — idempotent by event id, DLQ + redrive documented — while core flows keep working (degraded bell) when it is down.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 18. Requires Phases 16 and 17 done.
>
> **Knowledge companion:** background concepts for this phase — service extraction mechanics, strangler cutover, idempotent consumers by event id, DLQ + redrive, graceful degradation, backfill — are taught in [`phase-18-notification-service-knowledge.md`](phase-18-notification-service-knowledge.md). Read it before building the consumer and the stop/restart drill.

---

## 1. Concepts you are learning in this phase

### 1.1 Extraction via ports, not rewrites

The module was built behind a port with unique-key idempotency (Phase 16) and fed by outbox events (Phase 17). Extraction therefore changes *deployment and transport* — same behavior contract, new process boundary.

### 1.2 Idempotent consumers + DLQ/redrive

Kafka delivery is at-least-once: the consumer deduplicates by **event id**. Poison messages go to a dead-letter queue with a documented redrive procedure instead of blocking the partition or vanishing.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Event-id idempotency | Retries/restarts safe | “Exactly once” assumptions about brokers |
| DLQ + runbook | Failures are operable, not mysterious | Silent message loss |
| Degraded bell | Notification outage ≠ workflow outage | Core flows blocking on notification service |

---

## 2. Where this phase sits

- **Depends on:** Phase 16 (module + unique keys), Phase 17 (events on Kafka).
- **Unlocks:** Phase 19 inventory extraction (same playbook), Phase 22 separate deployments.
- **Out of scope:** inventory extraction (Phase 19), reworking notification semantics — behavior identical, proven by re-running the Phase 16 script.

Split/runbook deliverable: a documented drill (stop service → flows continue → restart → backfill).

---

## 3. What you will build

1. **Notification service:** own compose service; consumes step/org/request events from Kafka; stores notifications independently.
2. **Core integration:** bell/list calls the service API; core domain no longer owns notification tables.
3. **Idempotency + DLQ:** dedupe by event id; poison messages to DLQ with redrive doc/runbook.
4. **Degradation drill:** service stopped → flows continue, bell shows degraded state; restart → backfill, no duplicates.

---

## 4. UI test (exact script)

1. Re-run the **Phase 16 script unchanged** (submit → notify → remind → approve → resolve) against the extracted service — identical results.
2. Stop the notification service → submit/approve still work; bell shows degraded state.
3. Restart → notifications backfill with no duplicates.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Full lifecycle works with the service down (drill logged in the runbook).
- [ ] No duplicates after restart/backfill (event-id idempotency proven).
- [ ] Core contains no notification-table access (port/API only), mirroring Phase 19's rule.
- [ ] Close the phase: tick Phase 18 in `README.md`, learning-log paragraph, commit naming Phase 18.

## 6. Comprehension check

<details>
<summary>1. Why must the Phase 16 script pass unchanged?</summary>

Extraction that changes behavior is a rewrite, not an extraction. Identical externally-visible behavior is the proof the port was honest.
</details>

<details>
<summary>2. Why degraded instead of blocking when the service is down?</summary>

Notifications are not on the critical path of approvals/stock. Failure isolation is the reason to extract services at all.
</details>

## 7. Common pitfalls

- **Shared database access sneaking back:** core calls the service API/port only — no cross-service table reads.
- **No DLQ discipline:** every consume failure path needs a defined destination and redrive step.
- **Skipping the down-drill:** “works when up” is not done; the drill is the deliverable.

## 8. Next phase preview — Phase 19

Extract the Inventory service: sync stock-check API + events, manual-override fallback. See [`phase-19-inventory-service.md`](phase-19-inventory-service.md).
