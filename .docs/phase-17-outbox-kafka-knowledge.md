# Phase 17 Knowledge — The Dual-Write Problem, Transactional Outbox, Kafka KRaft, Versioned Events

> **Purpose:** the background knowledge Phase 17 assumes. The *build instructions and UI test* live in [`phase-17-outbox-kafka.md`](phase-17-outbox-kafka.md); this file teaches the concepts behind them — the dual-write problem, the transactional outbox pattern (same TX as the business write, incl. command executions), the relay, Kafka in KRaft mode (no Zookeeper), versioned ids-only events, at-least-once publishing, and console inspection.
>
> Prerequisites: previous phase knowledge in [`phase-16-notifications-reminders-knowledge.md`](phase-16-notifications-reminders-knowledge.md) (at-least-once + exactly-one *effect* thinking transfers directly), plus Phase 2 knowledge §3 (transactions/unit of work) and plan §2/§3. Read in order.
---
## 1. The dual-write problem — two systems, no shared transaction

**Dual write** = writing the same logical fact to two independent systems (here: PostgreSQL *and* Kafka) as two separate operations. There is no transaction spanning both, so every interleaving of failures breaks something:

| Failure point | Result |
|---|---|
| DB commits ✓ → crash before Kafka publish | **Lost event** — consumers never learn the fact happened |
| Kafka publishes ✓ → DB rolls back | **Phantom event** — consumers act on something that never happened |
| Publish unsure (network) → retry publish | **Duplicate event** — consumers must cope (Phase 18 dedupe) |

Publishing inside the request handler (guide comprehension Q1) lives in this table permanently. The fix is not retries around the publish — it is removing the second write from the critical moment entirely (§2).

## 2. The transactional outbox — one commit point

The **transactional outbox pattern**: write the event as a row in an **outbox table in the same database transaction** as the business write. One TX, one commit — atomicity by construction:

```mermaid
flowchart LR
  W[Write TX<br/>domain row + outbox row] -->|commit: both or neither| DB[(PostgreSQL)]
  DB --> R[Relay polls outbox]
  R -->|publish, then mark| K[Kafka KRaft]
  K --> C[Console tooling / future consumers<br/>Phase 18]
```

- **Outbox row** = pending event: `event_type`, payload (ids + correlation id, §5), `created_at`, published marker/timestamp.
- **Same TX, always** — including **command executions**: every covered write routed through `ChatRouter` (add-person, request lifecycle, step decisions…) appends its event in the executing use-case's transaction. The helper must *join the caller's* transaction/session; a helper that commits separately reintroduces dual-write (guide pitfall).
- **Atomicity test is the done-when:** force a failure mid-write → assert *neither* row exists, or both do — never domain-without-event or event-without-domain.

### 2.1 The outbox table's shape

| Column | Meaning |
|---|---|
| `id` | Event id — stable across republishes; consumers' dedupe key (§5) |
| `event_type` | e.g. `purchase_request.submitted.v1` (topic + version, §5) |
| `payload` (JSONB) | Ids + `correlation_id` only — no names/emails/amounts (§5) |
| `organization_id` | Tenant scope of the fact, for consumer-side filtering/tenancy checks |
| `created_at` | Commit order — the relay publishes oldest-first (§3) |
| `published_at` (nullable) | Set by the relay **after** broker ack; NULL = pending |

The writer is a small helper every covered use-case calls *inside its own TX* — conceptually `outbox.append(session, event_type, payload, correlation_id)` where passing the caller's session is the whole trick: no new session, no commit, no second write point. If you remember one implementation sentence, make it that one.

## 3. The relay — at-least-once publishing, crash-safe by design

The **relay** is a background process that drains the outbox to Kafka:

```text
loop: SELECT pending outbox rows (oldest first)
      → publish to Kafka → wait for broker ack
      → mark row published (only after ack!)
```

- **Mark after ack, never before** (guide pitfall): marking/delete before the broker confirms reintroduces loss on crash.
- **At-least-once** (Phase 16 knowledge §3, same contract): crash between publish-ack and mark → row still pending → republish → **duplicate in Kafka**. This is accepted by design: the relay guarantees *no loss*; consumers deduplicate by event id (Phase 18). Exactly-once *end-to-end* is explicitly out of scope (guide §2).
- **Stopped relay ≠ blocked writes:** with the relay down, writes still succeed and queue as pending rows (UI test step 2). Restart flushes the backlog in order (step 3) — per-aggregate order preserved logically because outbox rows commit in business order and the relay publishes oldest-first.
- Publishing latency is now *off* the user path: the request commits when the DB commits; Kafka catches up asynchronously. UI behavior must be **identical** — this phase is invisible (guide title).

### 3.1 Crash between publish and mark — the duplicate you accept on purpose

1. Relay publishes event `evt-77` (`step.decided.v1`) → broker acks (record durable in Kafka).
2. Relay process dies **before** setting `published_at`.
3. Restarted relay sees `evt-77` still pending → publishes it **again**. Kafka now holds two copies with the same event id.
4. Phase 18's consumer dedupes by event id (§5) → one logical effect. Nothing lost, nothing double-applied.

Compare step 3 with marking *before* ack: death between mark and publish would silently drop `evt-77` forever. At-least-once chooses the visible, harmless failure (duplicate) over the invisible, harmful one (loss) — the same engineering taste as Phase 16 §7, learned once, applied again.

## 4. Kafka & KRaft in one pass — topics, brokers, no Zookeeper

**Kafka** = a distributed, append-only log for event streams. Publishers append records to **topics** (named streams, one per event type here); consumers read them in order, independently. **Broker** = a Kafka server process storing topics. For this learning project: single-node Kafka in Compose (`infrastructure/` profile).

**KRaft mode** = Kafka's built-in consensus protocol (based on **Raft**: an algorithm by which a cluster agrees on leader/replication state **without an external coordinator**). Older Kafka required a separate **Zookeeper** service just for cluster metadata/leader election; KRaft folds that coordination into Kafka itself. Practical upshot for you: one fewer container, one less system to configure — but know *why*: the coordination job moved in-house, it did not disappear.

| Term | One-line meaning |
|---|---|
| Topic | Named append-only stream (e.g. `org.created`); events of one type land here |
| Broker | Kafka server node storing topics (single-node in this phase) |
| KRaft | Kafka's built-in Raft-based coordination; replaces external Zookeeper |
| Producer / consumer | Publisher to a topic (the relay) / reader applying events (Phase 18) |
| Broker ack | Kafka confirming the record was durably appended — relay marks published only then |

**Console inspection tooling** (guide build item 4): Kafka ships CLI tools (`kafka-topics --list`, `kafka-console-consumer`) usable via `compose exec` against the broker service to list topics and tail messages during tests — your eyes on the stream without writing a consumer.

```bash
# inside the broker container (names vary by image; via your compose service):
kafka-topics --bootstrap-server localhost:9092 --list
kafka-console-consumer --bootstrap-server localhost:9092 \
  --topic purchase_request.submitted.v1 --from-beginning
```

**Ordering, honestly scoped:** events land in a topic in append order; the relay's oldest-first drain (§3) plus per-aggregate commit order (§2) gives you *logical* per-aggregate order (submitted → decided → closed) without promising global ordering across unrelated aggregates — which consumers must not depend on anyway. Console tailing is also your UI-test step 1 evidence: run the golden path, then watch the five topics receive their logical 1:1 events.

## 5. Versioned, minimal events — ids + correlation id, never PII dumps

Phase 17's five v1 events (plan §4 Phase 17; guide §1.2):

| Event (`.v1` = compatibility promise) | Written when |
|---|---|
| `org.created.v1` | `add_organization` command execution commits |
| `assignment.created.v1` | `assign_person` execution commits |
| `purchase_request.submitted.v1` | Request submit flips draft → in-flow (version pinned) |
| `step.decided.v1` | Approve/reject(+comment) on a step commits |
| `purchase_request.closed.v1` | Request reaches its end node (fulfilled/rejected) |

Design rules:

- **`.v1` suffix = promise.** Within v1, changes must stay backward-compatible (adding an optional field is fine; renaming/removing/reinterpreting is not). A breaking change ships as `.v2` with both flowing during migration. The suffix is a contract with consumers you haven't met yet.
- **Ids + correlation id only — no payload dumps, no PII.** The body carries entity ids (`organization_id`, `request_id`, `step_id`, `event_id`…) plus a **correlation id**: one id stamped on every event caused by the same operation/flow, so a consumer (and Grafana traces in Phase 20) can follow one story across many events. Full records (names, emails, amounts) stay in the monolith DB; consumers fetch current state via APIs (Phase 18/19 pattern). Events signal *that* something happened — they are pointers, not copies (guide comprehension Q2: payloads go stale and leak data).
- **Event id = dedupe key.** Because publishing is at-least-once (§3), each event carries a stable id consumers use to ignore republishes — Phase 16's unique-key lesson, now on the consumer side (covered in [`phase-18-notification-service-knowledge.md`](phase-18-notification-service-knowledge.md)).

## 6. Verification shape — invisible change, visible events

Phase 17 changes no UI behavior, so its tests prove two different things:

1. **Atomicity (DB side):** forced failure during a covered write → domain row and outbox row both absent, or both present (§2). This is the outbox promise itself.
2. **Logical 1:1 (Kafka side):** replay the golden paths (chat add-person, full request lifecycle) → inspect topics with console tooling → events match the writes 1:1 logically (a duplicate republish after a relay crash is acceptable and dedupable by event id; a *loss* never is). Relay stop mid-flow → writes queue; restart → flush, nothing lost, per-aggregate order preserved (UI test steps 2–3).

Same golden paths passing byte-for-byte is itself a done-when item (guide pitfall: any UX change during an "invisible" phase belongs elsewhere).

## 7. Pitfalls expanded

- **Writing the outbox row outside the caller's TX** (own commit/session) → dual-write returns through the back door. One TX helper, joined transaction (§2).
- **Publishing to Kafka inside the request handler** → lost/phantom events on partial failure (§1). Outbox + relay only.
- **Marking published (or deleting) before broker ack** → crash loses events again. Ack first, mark second (§3).
- **Claiming exactly-once end-to-end** → relay republishes after crash by design; consumers dedupe by event id (§3, §5). Guide: at-least-once by design.
- **Payload dumps / PII in events** → stale copies, cross-service leaks, GDPR-style headaches. Ids + correlation id only (§5).
- **Breaking a `.v1` schema in place** → silent consumer breakage. Additive within v1; breaking = `.v2` (§5).
- **Changing UI behavior in an invisible phase** → golden paths must pass unchanged; scope discipline is the test (§6).
- **Relay as a write-blocking dependency** → stopped relay would freeze the app. Writes queue in outbox; relay catches up (§3).

## 8. Glossary

| Term | One-line meaning |
|---|---|
| Dual write | Same fact written to DB + Kafka separately — loss/phantom/duplicate windows |
| Transactional outbox | Event row written in the *same TX* as the domain write; one commit point |
| Outbox row | Pending event record (type, ids, correlation id) awaiting relay publication |
| Relay | Poller publishing pending rows to Kafka, marking published after broker ack |
| At-least-once publishing | Relay may republish after crash; no loss, duplicates possible |
| Topic / broker | Kafka's named event stream / server storing topics |
| KRaft | Kafka-native Raft coordination replacing external Zookeeper |
| Console consumer | CLI tail of a topic — inspect events during tests without a consumer service |
| Correlation id | One id linking all events of one operation/flow for tracing |
| `.v1` versioning | Compatibility promise in the event name; breaking change = new version |
| Ids-only event | Pointer payload (ids + correlation id), no PII dumps; consumers fetch state |

**Next step:** the hands-on sequence — outbox table + writer in every covered TX, relay to KRaft Kafka, five v1 schemas, console verification — is in [`phase-17-outbox-kafka.md`](phase-17-outbox-kafka.md) §3–§5.
