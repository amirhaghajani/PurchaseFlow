# Phase 3 — Deterministic Command Engine v1: Read Commands + Chart Through Chat

> **Goal in one sentence:** Typed text (English or Persian) and every nav button execute read commands through one deterministic pipeline — `ChatRouter` — with zero LLM calls, visible routing chips, and stored telemetry. Each tab is one conversation; the backend resolves implicit references from *that conversation's* history (tabs themselves are UI-only and never sent).
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 3 and §2. Requires Phase 2 done.
>
> **Knowledge companion:** background concepts for this phase — EN/FA normalization rules (Arabic ي/ك, ZWNJ, ة/ه), intent registry and slot capture, entity-resolution precedence (explicit → this conversation's history → active org), ambiguity clarification, RBAC read gate, `conversation_id` context, `CommandRouted` telemetry, routing tests — are taught in [`phase-03-command-engine-read-knowledge.md`](phase-03-command-engine-read-knowledge.md). Read it before building normalization and the registry.

---

## 1. Concepts you are learning in this phase

### 1.1 Deterministic routing pipeline

Every chat message flows: normalize → intent pattern match → entity resolution (explicit entity → **this conversation's history** → active org) → RBAC read gate → structured answer rendered in the same conversation. Unmatched text gets suggestions — no LLM fallback until Phase 13.

```mermaid
flowchart LR
  A[Typed text or nav button] --> B[Normalize EN/FA]
  B --> C[Intent registry]
  C -->|matched| D[Resolve entities<br/>explicit → conversation history → active org]
  C -->|no match| E[Suggestions<br/>no LLM yet]
  D --> F{RBAC read?}
  F -->|denied| G[Refusal with required role]
  F -->|allowed| H[Answer renders in<br/>same conversation]
```

### 1.2 Entity resolution belongs to backend data

Names/aliases resolve against the database with fixed precedence (plan §2): an entity named in the text first; otherwise entities established earlier **in this conversation** (identified by `conversation_id` — e.g. the unit in "who manages this unit?" after discussing that unit in the same thread); otherwise the active org (and, from Phase 13, long-term-memory defaults). Ambiguity — or no entity anywhere to supply the missing slot — produces deterministic clarification (option buttons), never a guess and never an LLM call. Conversation history is a hint only: the backend re-derives the entity and its organization from the database and re-checks RBAC, exactly as it would for an explicitly named entity. Tabs never reach the backend.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Intent registry (verb+object templates, slot capture) | Known commands are predictable, fast, free | Ad-hoc `if text == ...` scattered in components |
| Routing telemetry `CommandRouted{source,intent,latency_ms,llm_used,conversation_id}` | Rule-hit rate becomes measurable (Phase 7 benchmark) | “LLM savings” claimed without numbers |
| Conversation context (`conversation_id` + thread history) | Implicit references (“this unit”, “it”) resolve deterministically *within* the conversation where they were established, without any UI tab state reaching the backend | Every command re-naming its target; backend logic depending on which frontend tab is visible |
| Nav = command launcher | One execution path; transcript = audit trail | Components calling domain endpoints directly |

---

## 2. Where this phase sits

- **Depends on:** Phase 2 (orgs, units, persons, assignments, chart data).
- **Unlocks:** Phase 4 write commands (same pipeline + confirmation), Phase 7 `command_routing` benchmark corpus.
- **Out of scope:** write commands (Phase 4), LLM fallback (Phase 13), request drafts (Phase 8).

Module: `backend/app/command_engine/` (normalization, intent registry, entity resolution, RBAC gate, `ChatRouter`, telemetry) per plan §3.

Split point: **normalization + registry + `show_org_chart` first**, remaining read intents second.

---

## 3. What you will build

1. **Normalization:** lowercase, strip punctuation, collapse whitespace; FA rules (Arabic ي/ك → ی/ک, ZWNJ variants, ة/ه unification).
2. **Intent registry v1 (read):** `show_org_chart`, `show_unit`, `who_manages`, `switch_org`, `show_warehouses` — each declaring its permission. (No tab intents: tabs are UI-only, never commands.)
3. **Entity resolution:** unit/org/person names + aliases with explicit → this-conversation-history → active-org precedence; ambiguity → option buttons.
4. **RBAC read gate:** permissions derived from assignments in the resolved organization (`platform_admin` bypass).
5. **`ChatRouter`:** button → rule → unmatched response with suggestion chips; keyed by `conversation_id` (resolves implicit references from that thread's history; tabs never sent), stores `CommandRouted` telemetry (incl. `conversation_id`) for every routing.
6. **Nav launchers:** Organization Chart → `show_org_chart`, Requests → `show_requests`, Inbox → `show_inbox`, Flow → `show_flow`, Benchmarks → `show_benchmarks`; each posts its typed command into the **current conversation's** chat and the answer renders in that same conversation's left workspace with a `rule · no LLM` chip.
7. **Conversation context (not tab context):** implicit slot missing from text → look in this conversation's history (entities established earlier in the same thread); still missing → clarification options naming what is needed (e.g. “which unit?”), never a silent guess. Tab open/switch/close stays a frontend-only action (closing a tab never deletes its conversation's transcript server-side in this phase; unsaved local editor state asks locally first).
8. **Remove the Phase 2 direct chart path:** chart entry now goes through chat only (same data, new route).

---

## 4. UI test (exact script)

1. Click **Organization Chart** → right chat shows the typed command in the current conversation, left workspace renders the chart (identical data to Phase 2); chip shows `rule · no LLM`.
2. Type «نمودار سازمانی را نشان بده» → same chart in this conversation, chip shows rule routing.
3. Type “who is in the IT unit?” → member list in this conversation.
4. Type an ambiguous name → deterministic option buttons, no guess.
5. Type nonsense → suggestions, and no LLM call is logged.
6. **Conversation-context proof:** in one conversation, type “show the IT unit” then “who manages this unit?” (no unit named) → IT's manager, resolved from *this conversation's* history. Click **New tab** (fresh conversation) and type the identical sentence → clarification options (this conversation has no unit in its history — same text, different conversation, different outcome). Switch back to the first tab → its transcript/chart are untouched; no tab action ever appeared as a chat command.
7. Type “show the Support unit” in the first conversation → Support renders there (explicit entity beats conversation history); the rest of that conversation's earlier answers remain in its transcript.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Automated routing tests cover ≥2 EN + ≥2 FA phrasings per intent, plus the ambiguity path **and conversation-context cases** (same text → resolved in a conversation whose history names the unit, clarification in a fresh conversation).
- [ ] Frontend audit: no component fetches domain endpoints directly (chat endpoint + health only; requests carry `conversation_id`, never tab state).
- [ ] Every execution shows its routing source chip; telemetry events (incl. `conversation_id`) are stored; other conversations'/tabs' state is preserved across executions.
- [ ] Close the phase: tick Phase 3 in `README.md`, learning-log paragraph, commit naming Phase 3.

## 6. Comprehension check

<details>
<summary>1. A nav button is clicked. Trace exactly what happens.</summary>

Button posts typed command → appears in that conversation's right transcript (tagged with its `conversation_id`) → `ChatRouter` normalize/match → entities resolve explicit → this conversation's history → active org → RBAC read check → answer renders in the same conversation; transcript chip shows `rule · no LLM`.
</details>

<details>
<summary>2. Why not let an LLM resolve ambiguous names?</summary>

Resolution against active-org data is exact and auditable; an LLM guess could leak cross-org or pick the wrong seat. Ambiguity returns options instead.
</details>

<details>
<summary>3. The same sentence “who manages this unit?” is answered in one tab but clarifies in a fresh tab. Is that a bug?</summary>

No — tabs are UI-only; what differs is the **conversation**. Text that names no entity resolves against this conversation's history first (explicit → conversation history → active org): the conversation where IT was discussed answers, a fresh conversation (new tab) has no unit in its history and clarifies instead of guessing. The backend only ever received `conversation_id` — never which tab was visible.
</details>

## 7. Common pitfalls

- **Adding a direct REST call for convenience:** the Phase 3 audit must stay clean — chat + health only from the frontend.
- **FA normalization as an afterthought:** test FA phrasings from day one; Phase 7 measures EN/FA separately.
- **Skipping telemetry:** without `CommandRouted` events, later benchmarks and the Phase 20 dashboard have nothing to measure.
- **Trusting client-sent context:** `conversation_id` tells the backend *which thread's history* to consult — it never widens access. Entities/orgs from that history are re-derived from the database and RBAC re-checked server-side (a forged conversation id from another user/org must resolve nothing).
- **Leaking context across conversations:** implicit references must only use *this* conversation's history (plus, from Phase 13, long-term memory). Resolving “this unit” from a different tab/conversation the user merely opened would make results depend on invisible UI state — the exact bug the tab=UI-only rule removes.
- **Making tabs backend concepts:** no tab ids, tab intents, or target-tab addressing anywhere in the API. If a feature seems to need them, it belongs in frontend state or in `conversation_id` design — not in `ChatRouter`.

## 8. Next phase preview — Phase 4

Deterministic write commands: add org/unit/person/assignment/manager/category — each with confirmation card, RBAC, and audit entry. See [`phase-04-command-engine-write.md`](phase-04-command-engine-write.md).
