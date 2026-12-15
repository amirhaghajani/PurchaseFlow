# Phase 4 Knowledge — Write Commands, Confirmation Cards, Scoped RBAC, Audit

> **Purpose:** the background knowledge Phase 4 assumes. The *build instructions and UI test* live in [`phase-04-command-engine-write.md`](phase-04-command-engine-write.md); this file teaches the concepts behind them — the command pattern with confirmation, scoped RBAC, auditing every write, person linking by exact email, cancel semantics, and idempotency awareness.
>
> Prerequisites: previous phase knowledge in [`phase-03-command-engine-read-knowledge.md`](phase-03-command-engine-read-knowledge.md) (registry, resolution, RBAC read gate, telemetry), plus [`phase-02-multi-org-foundation-knowledge.md`](phase-02-multi-org-foundation-knowledge.md) §1–§2 (assignments, tenancy). Read in order.

---

## 1. Reads execute, writes confirm — the command pattern

Phase 3 reads (`show_org_chart`, `who_manages`) execute immediately: they change nothing, so showing an answer on parse is safe. A **write intent** (add an organization, a unit, a person, an assignment, a manager, a category) changes persisted data, so it follows the **command pattern with confirmation**: parse → resolve → permission-check → **confirmation card** → only on Confirm, execute.

This split is the safety core of the whole engine (plan §2 step 4): nothing persists on parse, and *every* write — "simple" ones included — shows the same card. The card is not decoration; it is the moment where resolved entities ("Sara", which Sara? in which org?) become visible to the human before they become facts in the database.

| Intent (plan §2) | Example | Required permission |
|---|---|---|
| `add_organization` | "add a new organization named …" | `platform_admin` only |
| `add_unit` | "add Data unit under IT" | `org_admin` |
| `add_person` | "add person Sara with email …" | `org_admin` |
| `assign_person` | "add Sara to Support as warehouse_manager" | `org_admin` (`unit_manager`: own unit only) |
| `set_unit_manager` | "make Ali manager of Support" | `org_admin` |
| `add_category` | "add category Facilities" | `org_admin` |

## 2. Confirmation-card lifecycle — a small state machine

A **confirmation card** is the rendered, human-readable summary of the typed slots ("Create Person Sara ‹sara@…› + assignment Org1/IT, roles=[expert]"). Its lifecycle is a state machine — one card, one pending decision:

```mermaid
stateDiagram-v2
  [*] --> pending : parse + resolve + RBAC pass
  pending --> confirmed : user clicks Confirm
  pending --> cancelled : user clicks Cancel / expires
  confirmed --> executed : use-case runs, audit written
  executed --> [*]
  cancelled --> [*] : nothing persisted
```

Rules that make this safe: the card is created only *after* permission passes (§3), so a plain member never receives a clickable card. Confirm carries the card's pending id (a server-side reference to the parsed slots) — not a fresh re-parse of the chat text — so what was reviewed is exactly what executes. Cancel applies the `cancelled` transition and persists nothing.

## 3. The write pipeline — permission gates are independent of the parser

**Independent** means: matching text (`assign_person` matched) never implies permission. The registry declares the required permission per intent; the engine checks **tiered RBAC** from the actor's assignments in the active org (P03 knowledge §6): `platform_admin` > `org_admin` > unit roles.

```text
typed text ─▶ match intent ─▶ resolve entities ─▶ RBAC check
                                                  │ denied → refusal naming required role
                                                  │ allowed ↓
                              confirmation card ─▶ Confirm ─▶ application use-case ─▶ audit + success answer
```

The gate sits *before* the card (deny early, show nothing actionable) and is re-checked at execution: between card and Confirm, assignments could have changed, so Confirm re-validates permission before calling the use-case. The same gate later guards LLM proposals (Phase 13) — parser source never changes the permission rule (plan §2 step 3).

## 4. Scoped RBAC — `unit_manager` may act only in their own unit

Tiered RBAC is not flat: `unit_manager` is a *unit-scoped* role (P02 knowledge §1.1: roles live on the assignment `(person, organization, unit, roles[], title)`). For `assign_person`, a `unit_manager` may add people only to **their own unit** — the unit named on their assignment in the active org. `org_admin` covers all units of the org; `platform_admin` bypasses all tiers (plan §2 table).

Scoping is checked against the *resolved target* — resolved unit's `organization_id` and id — not against the text. "Add Sara to Support" typed by the IT unit's manager resolves Support, compares it with the manager's own unit, and refuses with the required-role message. Hiding the button in the UI is cosmetic; this server-side check is the enforcement (guide §7).

## 5. Person linking by exact email — identity reuse without a privacy leak

**Person** is global (one human, P02 knowledge §1.1); organizations only hold *assignments* of persons. `add_person` / `assign_person` therefore have two cases:

- **Exact email/id given** ("…sara@…", or an id) → link that existing global Person. Email is a unique constraint, not a PK (P02 knowledge §1), so an exact match is a safe identity join: no duplicate Sara is created.
- **Name only** ("add Sara to IT") → names are ambiguous and, across orgs, private. Search is **limited to persons already assigned in the active org**; if several candidates match — or the person is not in this org at all — return deterministic options (P03 knowledge §5), never a global name search across tenants.

This adopted default (plan §6 Q1) is a privacy rule: an `org_admin` in Org1 must not be able to enumerate who exists in Org2 by trying names. Exact email is a deliberate, exact-identifier link; name guessing is not.

## 6. Audit entries — every write leaves a named trace

An **audit entry** is the stored record of a mutation: `{actor, intent, slots, source}` (plan §4 Phase 4) — who (`actor` person), which command (`intent`), with what resolved values (`slots`), via which path (`source=rule` in this phase; `button`/`llm` later). It is written as part of the same commit as the write itself (§7), never as best-effort logging after the fact.

Audit complements two other records: the chat transcript (what the user *saw and typed*) and `CommandRouted` telemetry (P03 knowledge §9: routing source, latency, `conversation_id`). Together they answer "who changed what, when, by which command?" — the foundation later phases build notifications on (Phase 16).

## 7. Confirm executes existing use-cases — no chat-only logic

**Use-case** (P01 knowledge §2.2) = the application-layer operation that owns a business action ("create assignment", "set unit manager"). Confirm calls the *same* use-case the domain endpoints and tests call — the chat engine adds parse/resolve/permission/confirm around it, but contains no second copy of the business rule (P01 knowledge §1.1 DRY).

Why: two copies of "link by email" diverge silently. One code path means person-linking (§5), tenancy scoping (P02 knowledge §2) and uniqueness constraints behave identically from chat, UI forms, and tests. Success returns a **structured response** (the created entity summary) rendered in the same conversation — e.g. the chart now shows Sara under both IT and Support after `assign_person` (guide §4 step 2).

## 8. Cancel semantics, double-submit and idempotency

**Cancel** is a first-class outcome, not an error: `pending → cancelled` (§2), **nothing persisted**, verified by chart + DB count in the UI test (guide §4 step 4). Expired/never-confirmed cards likewise persist nothing.

Two adjacent hazards to design against now, even before they bite:

- **Double-submit** — the user (or a retry) clicks Confirm twice. Guard: once a card is `confirmed → executed`, a second Confirm on the same pending id is rejected/no-op.
- **Idempotency** — *idempotent* means "running the same operation twice yields the same result as once" (P02 knowledge §7 seeds). For writes: the pending id executes at most once, and re-running `add_person` with an existing exact email links instead of duplicating (§5). Full retry-safety matters more in Phase 17 (outbox/Kafka) — Phase 4 needs the pending-id guard and the email-link rule.

## 9. Routing fixtures — the Phase 4 checkpoint

Phase 4 closes by growing the pytest routing corpus (P03 knowledge §9) to cover the new write intents in EN+FA. Each fixture asserts the full chain for writes: text → intent + slots → permission outcome → card (not execution) → Confirm executes / Cancel persists nothing. These fixtures are the seed of Phase 7's `command_routing` benchmark dataset — coverage measured now becomes a score later, not a demo claim.

## 10. Worked examples and negative tests — proving writes cannot leak

A **negative test** asserts that a forbidden action is refused (member writes, missing confirmation, cross-unit scope) — it proves the gate, not just the happy path. Phase 4's done-when is mostly negative tests (guide §5):

| Scenario | Actor | Expected outcome |
|---|---|---|
| "add a new organization named Nikan…" (EN) → card → Confirm | `platform_admin` | Org created; audit row written; org appears in switcher only after assignment |
| «یک سازمان جدید اضافه کن» (FA) → card → Confirm | `platform_admin` | Same path, FA pattern (§9 fixtures) |
| "add Sara to Support as warehouse_manager" (Sara already in IT) → Confirm | `org_admin` Org1 | Sara gains a second Org1 assignment; chart shows her under IT **and** Support (P02 §8) |
| Same command, plain member | member | RBAC refusal naming `org_admin`; no card, no write, no audit *mutation* row |
| "add Omar to Operations" (Omar manages IT only) | `unit_manager` (IT) | Refusal: target unit ≠ own unit (§4) |
| Card shown → Cancel | `org_admin` | `cancelled`; DB counts unchanged (guide §4 step 4) |
| Confirm clicked twice on one card | `org_admin` | First executes; second is rejected/no-op (§8) |
| "add Ali with email ali@…" where Ali exists globally | `org_admin` | Links existing Person by exact email; no duplicate (§5) |
| "add Ali to IT" (name only, two Alis in org) | `org_admin` | Deterministic options; nothing written until picked |

Each success row also asserts its audit entry (§6): actor, intent, resolved slots, `source=rule`. Each refusal asserts the inverse: zero new rows in the target table. Fixtures for the table above (EN+FA) become Phase 7's golden `command_routing` cases — write them so they can be lifted verbatim (§9).

### 10.1 Where the card lives

- The card renders **in the right chat transcript** (it is a chat answer), and stays visible after Confirm/Cancel as the record of what was reviewed.
- Confirm/Cancel buttons on the card **emit typed commands** like everything else (plan §0/§5): `confirm <pending_id>` / `cancel <pending_id>` appear in the transcript — they are not silent API calls hiding behind the card.
- The structured success answer replaces/updates the card area in the same conversation (e.g. the chart) — one execution, visible end to end: command → card → confirm command → success chip → audit row.
- An expired or already-decided card answers with an explicit message ("already executed"/"cancelled"), completing the §8 double-submit guard in user-visible form.

### 10.2 The one-line version for reviewers

Every Phase 4 write, from any source, must be able to answer four questions from stored records alone: *who* asked (actor), *what exactly* was reviewed (card slots), *who approved it* (the Confirm command in the transcript), and *what changed* (audit row + structured success). If a write cannot answer all four, it does not ship — that is the done-when (guide §5) restated as a review checklist.

## 11. Pitfalls expanded

- **Skipping the card for "simple" writes** → hidden mutations. Every write, every time; negative tests enforce it (guide §5).
- **Permission checked only in the frontend** (hidden button) → anyone can post the command. Server-side gate, re-checked at execution (§3, §4).
- **Chat-only business logic** → rules diverge from use-cases. Confirm calls existing use-cases (§7).
- **Global name search for persons** → cross-org privacy leak and wrong-person links. Exact email/id, or org-local options (§5).
- **Audit written "eventually"/best-effort** → a crashed write leaves no trace. Same commit as the mutation (§6).
- **Cancel that still writes** (e.g. executing on parse, card is theatre) → §1/§2 violated; test by DB count.
- **Double Confirm executing twice** → duplicate assignments. Pending id executes at most once (§8).
- **Confirm re-parsing chat text** → reviewed slots differ from executed slots. Execute the card's stored slots (§2).

## 12. Glossary

| Term | One-line meaning |
|---|---|
| Write intent | A command that mutates persisted data; always confirmation-gated |
| Confirmation card | Human-readable pending-write summary; nothing persists until Confirm |
| Pending id | Server reference to a card's parsed slots; executes at most once |
| Tiered RBAC | `platform_admin` > `org_admin` > unit roles, checked from assignments in the active org |
| Scoped role | `unit_manager` acts only on their own unit's assignments |
| Person linking | Reusing a global Person by exact email/id instead of creating a duplicate |
| Audit entry | `{actor, intent, slots, source}` stored with every write, same commit |
| Use-case | The one application operation Confirm (and tests/UI) execute |
| Idempotency | Running an operation twice = same result as once (pending-id guard, email link) |
| Double-submit | Confirm clicked/retried twice; second execution must be a no-op/rejection |

**Next step:** the hands-on sequence — `add_organization`/`add_unit` first, person/assignment commands second, confirmation + audit + negative tests throughout — is in [`phase-04-command-engine-write.md`](phase-04-command-engine-write.md) §3–§5.
