# Phase 4 — Deterministic Write Commands: Add Org/Unit/Person/Assignment/Manager/Category

> **Goal in one sentence:** Writes happen only as confirmed commands — rule parse → entity resolution → tiered RBAC → confirmation card → existing application use-case → audit entry — never as silent button-to-API calls.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 4 and §2. Requires Phase 3 done.
>
> **Knowledge companion:** background concepts for this phase — confirmation-card lifecycle, write-intent pipeline, scoped RBAC (`unit_manager`, own unit only), person linking by exact email, audit entries, cancel semantics and double-submit/idempotency, routing-test fixtures — are taught in [`phase-04-command-engine-write-knowledge.md`](phase-04-command-engine-write-knowledge.md). Read it before building confirmation cards.

---

## 1. Concepts you are learning in this phase

### 1.1 Command pattern with confirmation

Read intents execute immediately (Phase 3). **Write intents return a confirmation card** summarizing the typed slots in human-readable form; nothing persists until Confirm, and Confirm executes the same application use-cases the domain uses (no chat-only logic paths).

### 1.2 Permission gates are independent of the parser

The registry declares the required permission per intent; the engine checks tiered RBAC from assignments in the active org (`platform_admin` > `org_admin` > unit roles; `unit_manager` scoped to own unit). Denial returns a clear refusal naming the required role — for rule and (later) LLM paths alike.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Confirmation card | The user reviews resolved entities before anything persists | Writing on parse; hidden side-effects |
| Audit entry per write (actor, intent, slots, source) | Transcript + audit = complete record | Unlogged mutations |
| Exact-email person linking | Global Person reuse without privacy leak | Name-only global search across orgs |

---

## 2. Where this phase sits

- **Depends on:** Phase 3 (pipeline, registry, RBAC gate, telemetry).
- **Unlocks:** Phase 5 requests build on confirmed writes; Phase 7 benchmark corpus grows from Phase 3–4 fixtures.
- **Out of scope:** purchase requests (Phase 5), workflow assignment commands (Phase 11).

Split point: **`add_organization`/`add_unit` first**, person/assignment commands second.

Adopted default (plan §6 Q1): `assign_person` links an existing global Person by **exact email/id**; name-only ambiguity → options; name search limited to persons already assigned in the org.

---

## 3. What you will build

1. **Write intents:** `add_organization` (platform_admin only), `add_unit`, `add_person`, `assign_person`, `set_unit_manager`, `add_category` — EN + FA patterns registered like Phase 3 reads.
2. **Confirmation cards:** human-readable slot summary rendered in chat (e.g. “Create Person Sara <sara@…> + assignment Org1/IT roles=[expert]”).
3. **Confirm/Cancel execution:** Confirm runs the application use-case and returns a structured success response (+ chart refresh prompt/push); Cancel persists nothing.
4. **Person linking rules:** exact email/id links existing global Person; name-only → deterministic options.
5. **Audit entries** for every write command (actor, intent, slots, source=rule).
6. **Routing-test fixtures (checkpoint):** pytest corpus quantifying rule coverage — this dataset later becomes the Phase 7 `command_routing` benchmark.

---

## 4. UI test (exact script)

1. As `platform_admin`, chat (EN and FA) “add a new organization named …” → confirmation card → Confirm → org exists; it appears in the switcher only after an assignment.
2. As `org_admin`, “add Sara to Support unit as warehouse_manager” (Sara already in IT) → confirm → chart shows Sara in both units.
3. As a plain member, same command → RBAC refusal naming the required role.
4. Cancel a confirmation → nothing persisted (verify via chart + DB count).

---

## 5. Verification checklist (the plan's "done-when")

- [ ] No write intent executes without confirmation + permission + audit (automated negative tests).
- [ ] Cancel path persists nothing; successes return structured responses.
- [ ] Routing fixtures cover the new intents in EN + FA.
- [ ] Close the phase: tick Phase 4 in `README.md`, learning-log paragraph, commit naming Phase 4.

## 6. Comprehension check

<details>
<summary>1. Why does Confirm call existing use-cases instead of chat-specific logic?</summary>

One business-logic path: chat, future UI, and tests all execute the same use-case, so rules like person linking and scoping cannot diverge.
</details>

<details>
<summary>2. Why exact-email linking but name-only options?</summary>

Email/id is an exact global identity match; names are ambiguous and private across orgs, so name-only search is limited to the active org with deterministic clarification.
</details>

## 7. Common pitfalls

- **Skipping the confirmation card for “simple” writes:** every write, every time — negative tests enforce it.
- **Checking permission in the frontend:** RBAC is server-side per intent; UI hiding is not enforcement.
- **Forgetting audit on success paths:** audit is a requirement, not logging decoration.

## 8. Next phase preview — Phase 5

Purchase requests: manual form, org-scoped, submit pins the assigned workflow version. See [`phase-05-purchase-requests.md`](phase-05-purchase-requests.md).
