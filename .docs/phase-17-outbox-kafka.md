# Phase 17 — Transactional Outbox + Kafka Producer (Invisible Change)

> **Goal in one sentence:** Every write (including command executions) atomically writes its domain row(s) *and* an outbox event in one transaction; a relay publishes versioned events to single-node Kafka (KRaft) with zero dual-write loss.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 17. Requires Phase 16 done. UI behavior must not change.
>
> **Knowledge companion:** background concepts for this phase — the dual-write problem, the transactional outbox, relay design, Kafka KRaft mode (no Zookeeper), versioned ids-only events, at-least-once publishing, console inspection — are taught in [`phase-17-outbox-kafka-knowledge.md`](phase-17-outbox-kafka-knowledge.md). Read it before writing the outbox helper.

---

## 1. Concepts you are learning in this phase

### 1.1 The dual-write problem and the outbox solution

Writing to Postgres *and* Kafka separately can lose or duplicate events when one side fails. The **transactional outbox** writes the event row in the *same TX* as the domain write; a relay then publishes at-least-once, and consumers deduplicate (Phase 18). Atomicity is proven by a forced-failure test: neither row or both rows — never one without the other.

### 1.2 Versioned, minimal events

Events carry ids + correlation id only (no payload dumps): `org.created.v1`, `assignment.created.v1`, `purchase_request.submitted.v1`, `step.decided.v1`, `purchase_request.closed.v1`. The `.v1` suffix is a compatibility promise.

```mermaid
flowchart LR
  A[Write TX: domain row + outbox row] --> B[Relay polls outbox]
  B --> C[Kafka KRaft]
  C --> D[Console tooling / future consumers]
```

---

## 2. Where this phase sits

- **Depends on:** Phases 2–6 writes (org/assignment/request/step lifecycle) — all must route through outbox-writing transactions.
- **Unlocks:** Phase 18 notification service, Phase 19 inventory events, Phase 20 consumer-lag metrics/headers.
- **Out of scope:** consumers (Phase 18), exactly-once end-to-end claims — relay is at-least-once by design.

Infrastructure: Kafka (KRaft, no Zookeeper) + console tooling in compose profiles (`infrastructure/`).

---

## 3. What you will build

1. **Outbox table + writer:** every covered write appends its event in the same transaction (incl. command executions).
2. **Relay:** polls outbox, publishes to Kafka KRaft, marks published; stopped relay queues events without blocking writes.
3. **Event schemas v1** for the five lifecycle events above (ids + correlation id only).
4. **Kafka console tooling** in compose for inspecting topics/messages during tests.

---

## 4. UI test (exact script) — golden paths unchanged, events verified

1. Repeat golden paths (chat add-person, full request lifecycle) → Kafka events match 1:1 logically with the writes.
2. Stop the relay mid-flow → writes still succeed and queue in the outbox.
3. Restart the relay → queued events flush; nothing lost, order per aggregate preserved logically.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Atomicity test passes: forced failure yields neither row or both rows (domain + outbox).
- [ ] All five v1 events published with correlation ids; UI behavior identical to before.
- [ ] Relay stop/restart loses nothing (flush verified).
- [ ] Close the phase: tick Phase 17 in `README.md`, learning-log paragraph, commit naming Phase 17.

## 6. Comprehension check

<details>
<summary>1. Why not publish to Kafka inside the request handler?</summary>

Two systems, two failure modes: DB commit + publish cannot be atomic. The outbox makes the DB the single commit point; publishing becomes a retryable side effect.
</details>

<details>
<summary>2. Why ids-only events?</summary>

Payloads go stale and leak data across services. Consumers fetch current state via APIs (Phase 18/19 pattern); events signal *that* something happened.
</details>

## 7. Common pitfalls

- **Writing events outside the TX:** the helper must join the caller's transaction — a separate commit reintroduces dual-write.
- **Relay deleting before publish ack:** mark published only after broker ack, or losses return.
- **Changing UI behavior during an “invisible” phase:** golden paths must pass byte-for-byte; any UX change belongs elsewhere.

## 8. Next phase preview — Phase 18

Extract the Notification service: its own compose service consuming Kafka, idempotent and degradable. See [`phase-18-notification-service.md`](phase-18-notification-service.md).
