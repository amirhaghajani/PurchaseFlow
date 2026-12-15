# Phase 3 — Deterministic Command Engine v1: Read Commands + Chart Through Chat

> **Goal in one sentence:** Typed text (English or Persian) and every nav button execute read commands through one deterministic pipeline — `ChatRouter` — with zero LLM calls, visible routing chips, stored telemetry, and answers that land in (or refresh) the correct left-workspace tab: the right-side text works on the **active tab**.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 3 and §2. Requires Phase 2 done.
>
> **Knowledge companion:** background concepts for this phase — EN/FA normalization rules (Arabic ي/ك, ZWNJ, ة/ه), intent registry and slot capture, entity-resolution precedence (explicit → active tab → active org), ambiguity clarification, RBAC read gate, tab addressing, `CommandRouted` telemetry, routing tests — are taught in [`phase-03-command-engine-read-knowledge.md`](phase-03-command-engine-read-knowledge.md). Read it before building normalization and the registry.

---

## 1. Concepts you are learning in this phase

### 1.1 Deterministic routing pipeline

Every chat message flows: normalize → intent pattern match → entity resolution (explicit entity → **active-tab context** → active org) → RBAC read gate → structured answer in the target tab (refresh active tab in place, or open/focus a new tab). Unmatched text gets suggestions — no LLM fallback until Phase 13.

```mermaid
flowchart LR
  A[Typed text or nav button] --> B[Normalize EN/FA]
  B --> C[Intent registry]
  C -->|matched| D[Resolve entities<br/>explicit → active tab → active org]
  C -->|no match| E[Suggestions<br/>no LLM yet]
  D --> F{RBAC read?}
  F -->|denied| G[Refusal with required role]
  F -->|allowed| H[Refresh active tab<br/>or open/focus target tab]
```

### 1.2 Entity resolution belongs to backend data

Names/aliases resolve against the database with fixed precedence (plan §2): an entity named in the text first; otherwise the **active tab's context** carried with the request (e.g. the unit of the active unit tab, the request of the active request tab); otherwise the active org. Ambiguity — or an active tab that cannot supply the missing slot — produces deterministic clarification (option buttons), never a guess and never an LLM call. The tab context is a hint only: the backend re-derives the entity and its organization from the database and re-checks RBAC, exactly as it would for an explicitly named entity.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Intent registry (verb+object templates, slot capture) | Known commands are predictable, fast, free | Ad-hoc `if text == ...` scattered in components |
| Routing telemetry `CommandRouted{source,intent,latency_ms,llm_used,target_tab_kind,target_tab_id}` | Rule-hit rate becomes measurable (Phase 7 benchmark) | “LLM savings” claimed without numbers |
| Active-tab context + target-tab addressing | One shared chat can drive many open tabs; implicit references (“this unit”, “it”) resolve deterministically | Every command re-naming its target, or answers clobbering the view the user is looking at |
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
2. **Intent registry v1 (read):** `show_org_chart`, `show_unit`, `who_manages`, `switch_org`, `show_warehouses` — each declaring its permission — plus tab intents `switch_tab`, `close_tab`, `list_tabs` (“switch to the Sara tab”, «این تب را ببند», …).
3. **Entity resolution:** unit/org/person names + aliases with explicit → active-tab → active-org precedence; ambiguity → option buttons.
4. **RBAC read gate:** permissions derived from assignments in the resolved organization (`platform_admin` bypass).
5. **`ChatRouter`:** button → rule → unmatched response with suggestion chips; accepts the active-tab context payload, addresses every answer to a target tab, stores `CommandRouted` telemetry (incl. target-tab fields) for every routing.
6. **Nav launchers:** Organization Chart → `show_org_chart`, Requests → `show_requests`, Inbox → `show_inbox`, Flow → `show_flow`, Benchmarks → `show_benchmarks`; each posts its typed command into the right chat and renders the answer in its left tab (open/focus + activate, deduplicated by kind+entity+org) with a `rule · no LLM → tab: …` chip.
7. **Active-tab targeting:** same kind+entity as the active tab → refresh it in place (other tabs' state untouched); different entity/kind → open/focus its tab and activate it; implicit slot missing and active tab cannot supply it → clarification options naming what is needed (e.g. “open a workflow tab or name one”), never a silent guess. Closing the active tab by command/header activates a neighbour (right, else left, else empty-state placeholder); closing a tab with unsaved local state asks locally first.
8. **Remove the Phase 2 direct chart path:** chart entry now goes through chat only (same data, new route).

---

## 4. UI test (exact script)

1. Click **Organization Chart** → right chat shows the typed command, left workspace opens/focuses the Organization Chart tab (identical data to Phase 2) and it becomes active; chip shows `rule · no LLM → tab: Organization Chart`.
2. Type «نمودار سازمانی را نشان بده» → same chart tab refreshed in place (no duplicate tab), chip shows rule routing.
3. Type “who is in the IT unit?” → member list (new/focused unit tab for IT).
4. Type an ambiguous name → deterministic option buttons, no guess.
5. Type nonsense → suggestions, and no LLM call is logged.
6. **Active-tab proof:** with the IT unit tab active, type “who manages this unit?” (no unit named) → IT's manager, resolved from the active tab. Click the Organization Chart tab header, type the identical sentence → resolves against that tab instead (clarification options if it holds no single unit — same text, different active tab, different correct target). Type «این تب را ببند» on the chart tab → active tab closes, neighbour activates, command visible in transcript; type “what tabs are open?” → the open tabs listed.
7. Type “show the Support unit” while IT is active → Support tab opens/focuses and activates (explicit entity beats active tab); the IT tab still shows IT unchanged afterwards.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Automated routing tests cover ≥2 EN + ≥2 FA phrasings per intent, plus the ambiguity path **and active-tab cases** (same text → different targets under different active tabs; tab-incompatible → clarification).
- [ ] Frontend audit: no component fetches domain endpoints directly (chat endpoint + health only; tab context travels inside the chat request).
- [ ] Every execution shows its routing source chip **and target tab**; telemetry events (incl. `target_tab_kind/id`) are stored; other tabs' state is preserved across executions.
- [ ] Close the phase: tick Phase 3 in `README.md`, learning-log paragraph, commit naming Phase 3.

## 6. Comprehension check

<details>
<summary>1. A nav button is clicked. Trace exactly what happens.</summary>

Button posts typed command → appears in right transcript (with active-tab context attached) → `ChatRouter` normalize/match → entities resolve explicit → active tab → active org → RBAC read check → answer refreshes the target tab (or opens/focuses it); transcript chip shows `rule · no LLM → tab: …`.
</details>

<details>
<summary>2. Why not let an LLM resolve ambiguous names?</summary>

Resolution against active-org data is exact and auditable; an LLM guess could leak cross-org or pick the wrong seat. Ambiguity returns options instead.
</details>

<details>
<summary>3. The same sentence “who manages this unit?” gives different answers on two tabs. Is that a bug?</summary>

No — it is the active-tab rule working as specified: text that names no entity resolves against the active tab's context first (explicit → active tab → active org). The chip names the tab that supplied the context, so the result is auditable; when the active tab cannot supply the slot, the engine clarifies instead of guessing.
</details>

## 7. Common pitfalls

- **Adding a direct REST call for convenience:** the Phase 3 audit must stay clean — chat + health only from the frontend.
- **FA normalization as an afterthought:** test FA phrasings from day one; Phase 7 measures EN/FA separately.
- **Skipping telemetry:** without `CommandRouted` events, later benchmarks and the Phase 20 dashboard have nothing to measure.
- **Trusting the client-sent tab context:** `organization_id`/entity ids in the chat payload are resolution hints — re-derive them from the database and re-check RBAC server-side (a tampered tab context must never widen access).
- **Per-tab chat transcripts:** there is one shared transcript; tabs differ in workspace context, not in conversation history. Splitting the transcript would break the audit-trail rule.
- **Duplicating tabs:** opening the same kind+entity+org focuses the existing tab; a second copy of the same request/workflow tab invites divergent local state.

## 8. Next phase preview — Phase 4

Deterministic write commands: add org/unit/person/assignment/manager/category — each with confirmation card, RBAC, and audit entry. See [`phase-04-command-engine-write.md`](phase-04-command-engine-write.md).
