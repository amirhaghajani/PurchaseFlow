# Phase 3 Knowledge — Deterministic Read Routing, EN/FA Normalization, Resolution & Telemetry

> **Purpose:** the background knowledge Phase 3 assumes. The *build instructions and UI test* live in [`phase-03-command-engine-read.md`](phase-03-command-engine-read.md); this file teaches the concepts behind them — deterministic routing, text normalization (EN+FA), the intent registry, entity-resolution precedence, ambiguity clarification, the RBAC read gate, conversation context (`conversation_id`), `CommandRouted` telemetry, and routing tests.
>
> Prerequisites: previous phase knowledge in [`phase-02-multi-org-foundation-knowledge.md`](phase-02-multi-org-foundation-knowledge.md) (tenancy scoping, assignments, chart rendering), plus [`phase-01-runnable-skeleton-knowledge.md`](phase-01-runnable-skeleton-knowledge.md) §1–§3 (clean code, DDD layers, ports/adapters). Read in order.

---

## 1. Deterministic routing — the same input always takes the same path

**Deterministic** means: given the same input text, the same database data, and the same active context, you always get the same result — no randomness, no model guesswork. Phase 3 builds a **deterministic command engine**: typed text and nav buttons are matched by rules written in code, executed through one pipeline called `ChatRouter`, with **zero LLM calls** (LLM fallback arrives only in Phase 13 — see [`purchaseflow-plan.md`](purchaseflow-plan.md) §2).

```mermaid
flowchart LR
  A["Typed text or nav button<br/>+ conversation_id"] --> B["1. Normalize EN/FA"]
  B --> C["2. Match intent registry<br/>capture slots"]
  C -->|no match| E["Suggestions + chips<br/>no LLM yet"]
  C -->|matched| D["3. Resolve entities<br/>explicit → conversation history → active org"]
  D --> F["4. RBAC read gate"]
  F -->|denied| G["Refusal naming required role"]
  F -->|allowed| H["5. Structured answer<br/>→ same conversation"]
  H --> I["6. CommandRouted telemetry"]
```

Why one pipeline matters: Phase 1's clean-code rule (P01 knowledge §1.3) forbids scattered `if text == ...` checks in components. `ChatRouter` is the single place where text becomes action, so the right-side transcript is a complete, auditable record of everything the user did (plan §0/§5 UI invariant).

## 2. Normalization — making "SHOW the-CHART!!" and «نمودار…» comparable

**Normalization** is a pure function that rewrites messy user text into one canonical form before matching, so trivial differences (capital letters, punctuation, keyboard variants) do not create different commands. It changes nothing about meaning; it only removes surface noise.

| Rule | Example in → out | Why |
|---|---|---|
| Lowercase (EN) | `Show Org Chart` → `show org chart` | `SHOW` and `show` are one command |
| Strip punctuation | `who manages Support?` → `who manages support` | `?`/`!`/`.` carry no intent |
| Collapse whitespace | `show   the  chart` → `show the chart` | Extra spaces/tabs are accidents |
| Arabic ي → Persian ی | كتاب/ي with Arabic letters → ی/ک forms | FA users may type on Arabic keyboards |
| Arabic ك → Persian ک | `كی` → `کی` | Same letter shapes, different codepoints |
| Remove ZWNJ variants | `می‌خواهم` variants → one form | ZWNJ (نیم‌فاصله) is typed inconsistently; plan §2 says remove its variants for matching |
| Unify ة/ه | ة → ه in matching form | Two spellings of the same ending |

Two disciplines follow. First, normalization is **lossless for intent, lossy for display**: the original text stays in the transcript; only the matching copy is normalized. Second, it must be applied identically to the incoming text *and* to the patterns/aliases it is matched against — normalizing one side only is the classic bug (P07 measures this: breaking a FA rule must visibly drop FA accuracy).

## 3. Intent registry and slot capture — commands declared, not scattered

An **intent** is a named command the system understands, e.g. `show_org_chart`. The **intent registry** is one declarative list where each intent states: its name, its text patterns (verb+object templates), its permission, and whether it reads or writes. `ChatRouter` *executes* the registry; it does not contain the patterns itself (P01 knowledge §1.2, SRP test).

A **slot** is a named hole in a pattern that captures part of the text — a unit name, an org name, a person name. Example: `who is in the {unit} unit?` with input "who is in the IT unit?" captures `unit = "IT"`.

Phase 3 registers the read intents from plan §2: `show_org_chart`, `show_unit`, `who_manages`, `switch_org`, `show_warehouses`. (No tab intents exist: tabs are UI-only — §7.) Nav buttons are just pre-filled patterns: clicking **Organization Chart** posts the typed command `show org chart` into the current conversation's right chat — identical to the user typing it.

## 4. Entity resolution — explicit → conversation history → active org

Matching an intent is not enough: `{unit}` captured the *text* "IT", but the engine still needs the *database row* for IT — in which organization? **Entity resolution** is that lookup against backend data (never an LLM guess), with a fixed precedence (plan §2):

1. **Explicit entity named in the text wins.** "show the Support unit" in a conversation that has been discussing IT → Support is shown; the earlier IT discussion in the transcript is untouched (guide §4 step 7). Text beats context.
2. **This conversation's history supplies missing slots.** Every chat request carries only its `conversation_id`; the backend consults *that thread's* earlier messages. "who manages this unit?" names nothing, so the unit established earlier in the same conversation is used. "it" / "this unit" are *implicit references* — they point at what this conversation already established. A different conversation (another tab) has its own history and resolves independently.
3. **Global active org/person context is the last fallback** (and, from Phase 13, long-term-memory defaults sit between history and this fallback — plan §2). `show_org_chart` with no unit named resolves against the active organization (Sara acting in Org1 → Org1's chart).

Conversation history is a **hint, not trust** (P02 knowledge §2 rule 3): the backend re-derives the entity and its real organization from the database and re-checks membership (P02 knowledge §6) before answering. A forged `conversation_id` belonging to another user/org must resolve nothing.

## 5. Ambiguity — clarify with options, never guess

**Ambiguity** means the text could honestly mean two different things: two units named "Data" (in one org, or across orgs), a name matching two persons, or no entity available to supply the missing slot (ask "who manages this unit?" in a *fresh* conversation — nothing has been discussed there yet).

Deterministic behaviour, in order: if exactly one candidate fits the resolved scope (active org, permissions), use it. If several fit — or none does — return a **clarification**: option buttons listing the candidates (or naming what is needed: "which unit?"). The user picks; the picked option re-enters the same pipeline. This is also the security shape: guessing across orgs could leak another tenant's existence (P02 knowledge §2 rule 2, 404-not-403).

## 6. RBAC read gate — permission derived from assignments

**RBAC** (role-based access control) decides *who may run what*. PurchaseFlow tiers (plan §0): `platform_admin` (global bypass) > `org_admin` (assignment role in the org) > unit-level roles > plain member. The registry declares each intent's required permission; the gate checks the actor's **assignments in the resolved organization** (P02 knowledge §1.1 — Sara's Org1 seats grant nothing in Org2).

Phase 3 read intents require membership of the active org. Denial is an explicit refusal naming the required role — never a silent empty result (P01 knowledge §1.1, "explicit errors"). The gate sits *after* resolution and *before* execution, and the same gate will guard Phase 4 writes and Phase 13 LLM proposals alike (plan §2 step 3).

## 7. Conversations and tabs — UI state vs backend identity

**Each tab is one conversation, and tabs are UI-only.** The frontend maps tab → `conversation_id` locally; switching, opening, and closing tabs never calls the backend and never appears in any transcript. The backend's only handle is the `conversation_id` on each chat request, and every structured answer renders in the conversation it was asked in (the frontend routes by that id) — plan §2 step 4. There is no target-tab addressing, no tab deduplication, and no tab intents in the registry.

| Situation | Behaviour |
|---|---|
| Command asked in conversation A | Answer renders in A's transcript + workspace; conversation B (another tab) untouched |
| Implicit reference ("this unit") | Resolved from A's history only — never from B's, never from which tab is visible |
| User switches/closes a tab | Frontend state change only; B's stored transcript server-side is unaffected |
| Same conversation in two tabs / history list | **Deferred** (plan stretch backlog) — until then, one conversation per tab |

Closing a tab with unsaved local editor state asks locally first (the Phase 1 unsaved-state exception); closing a tab does not delete server-side conversation history in this phase.

## 8. Chart through chat — removing the direct path

Phase 2 rendered the chart by a direct component fetch — a deliberate temporary proof (P02 knowledge §8). Phase 3's `show_org_chart` returns the *same* structured data (units tree + persons under each assignment seat, from P02 knowledge §5/§8) through chat, and the guide requires **deleting the direct endpoint call**: the frontend may call only the chat endpoint and `/health` (P01 knowledge §3 frontend rule, plan §5). The audit is a done-when: search the frontend for domain-endpoint fetches; there must be none. This is what makes the transcript a complete audit trail.

## 9. Telemetry and routing tests — proving it, not claiming it

**Telemetry** here is one stored event per routing: `CommandRouted{source: button|rule|llm, intent, latency_ms, llm_used, conversation_id}` (plan §2 step 6). **Latency** is wall-clock milliseconds from request to answer. In Phase 3 `source` is only `button` or `rule` and `llm_used` is always `false` — that is the measurable proof behind the `rule · no LLM` chip, and it feeds Phase 7's `command_routing` benchmark (rule-hit and misroute rates) and Phase 20's dashboard. "LLM savings" without these events would be an invented number — forbidden by plan §5.

Done-when tests (guide §5): **routing tests** — pytest cases asserting text → intent + slots + result — covering **≥2 EN + ≥2 FA phrasings per intent**, the ambiguity path (options, no guess), and conversation-context cases ("who manages this unit?" after discussing IT *in the same conversation* → IT's manager; identical text in a fresh conversation → clarification). FA phrasings are tested from day one (§2), not added later.

## 10. Worked examples — tracing commands end to end

A **token** is one word after normalization splits the text on spaces. Matching tries registry patterns **in declared order**; the first pattern whose tokens fit (fixed words equal, `{slots}` capturing the rest) wins — so more specific patterns are declared before generic ones, and the result is reproducible.

| Input (context) | Intent + slots | Resolution | Answer |
|---|---|---|---|
| Nav click **Organization Chart** | `show_org_chart {}` | active org (Org1) | chart data in current conversation |
| «نمودار سازمانی را نشان بده» (same conversation) | `show_org_chart {}` | active org (Org1) | chart again in this conversation |
| "who is in the IT unit?" | `show_unit {unit: "IT"}` | explicit "IT" in active org → Org1/IT row | member list in this conversation |
| "who manages this unit?" (IT discussed earlier *in this conversation*) | `who_manages {unit: missing}` | conversation history → Org1/IT | IT's manager (`manager_person_id`, P02 §5) |
| "who manages this unit?" (fresh conversation/new tab) | `who_manages {unit: missing}` | no unit in this conversation's history → clarification | options: "which unit?" |
| "show the Support unit" (IT discussed in this conversation) | `show_unit {unit: "Support"}` | explicit beats conversation history | Support shown in this conversation; earlier IT answers stay in transcript |
| "who is in the Data unit?" (two Data units in scope) | `show_unit {unit: "Data"}` | two candidates → options | option buttons, no guess (§5) |
| "asdf qwer" (nonsense) | no match | — | suggestions; `llm_used=false` in telemetry |

Aliases live **per org** with the entity (Org1's "IT" alias need not exist in Org2), and alias lookup runs inside the resolved scope — an alias from another tenant can never match (§4–§5). This is why resolution belongs to backend data: the database row, scoped by org, is the only thing that can make "IT" unambiguous — a model guessing from text alone cannot know which org's IT you mean.

### 10.1 Pattern order — deterministic NLP, not ad-hoc ifs

Pattern matching in this engine is deliberately simple (**deterministic NLP**: fixed rules over tokens, no statistics, no model):

- Patterns are tried **in declared registry order**; first fit wins (§10).
- A pattern is a token sequence: literal tokens must equal, `{slot}` tokens capture exactly the words the template allows (usually one entity phrase).
- More specific patterns go first ("who manages the {unit} unit?" before a generic "who … unit?" pattern, if one ever exists).
- Normalization (§2) runs first, so pattern literals are stored already normalized.
- No match is a *successful* outcome with a defined answer (suggestions), never an exception or a guess (§5, §9).

This simplicity is the point: behaviour is auditable line by line, tests (§9) enumerate it exhaustively, and Phase 13's LLM fallback only ever sees what rules provably cannot handle.

## 11. Pitfalls expanded

- **Direct REST call "for convenience"** → audit fails, transcript stops being a complete record. Chat + health only (§8).
- **Normalizing input but not patterns/aliases** (or only EN) → FA commands match a demo and break on real keyboards; §2's table applied to *both* sides, FA tests in §9.
- **Trusting client-sent context** → a forged `conversation_id` or claimed org reads another tenant/user's history. Hint → re-derive from DB → RBAC (§4, P02 §2).
- **`if text == ...` chains in components** → untestable, duplicated per screen. Registry only (§3).
- **Skipping `CommandRouted` storage** → Phase 7 has nothing to measure; rule-hit rate becomes fiction (§9).
- **Backend depending on visible-tab state** → results change when the user clicks a tab header, with no trace in any transcript. Backend context is `conversation_id` + history only (§7).
- **Leaking one conversation's context into another** → "this unit" silently resolves from a different thread. History is per-conversation (§4); cross-conversation facts belong to long-term memory (Phase 13), never to tab visibility.
- **Guessing on ambiguity** → wrong unit/person, possible cross-org leak. Options or clarification (§5).

## 12. Glossary

| Term | One-line meaning |
|---|---|
| Deterministic | Same input + data + context → always the same result, no guessing |
| Normalization | Canonical rewrite (case, punctuation, whitespace, FA letter unification) before matching |
| ZWNJ | U+200C "نیم‌فاصله" joiner; typed inconsistently, removed for matching (plan §2) |
| Intent / registry | Named command / the one declared list of patterns, slots, permissions |
| Slot | Named captured hole in a pattern, e.g. `{unit}` in "who is in the {unit} unit?" |
| Entity resolution | Text name → database row, precedence explicit → conversation history → active org |
| Implicit reference | "this unit" / "it" — resolved from *this conversation's* history |
| Clarification | Deterministic options when candidates are several or no slot can be supplied |
| RBAC gate | Server-side permission check from assignments in the resolved org |
| Conversation (tab) | One thread per UI tab; tab is frontend-only state, backend sees only `conversation_id` |
| `CommandRouted` | Stored telemetry per routing: source, intent, latency, `llm_used`, `conversation_id` |
| Routing test | Automated text → intent/slots/result assertion (EN+FA, ambiguity, conversation-context) |

**Next step:** the hands-on sequence — normalization + registry + `show_org_chart` first, remaining reads second, then nav launchers and the direct-path removal — is in [`phase-03-command-engine-read.md`](phase-03-command-engine-read.md) §3–§5.
