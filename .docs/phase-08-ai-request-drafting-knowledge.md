# Phase 8 Knowledge — AI Request Drafting: Extraction, Classification, Unknown Items

> **Purpose:** the background knowledge Phase 8 assumes. The *build instructions and UI test* live in [`phase-08-ai-request-drafting.md`](phase-08-ai-request-drafting.md); this file teaches the concepts behind them — reusing the Phase-1 provider port, catalog-grounded extraction, category classification, unknown-item flagging, and the draft-vs-save boundary.
>
> Prerequisites: Phase 7 knowledge (benchmark suites, fake-provider intelligence) in [`phase-07-benchmark-harness-knowledge.md`](phase-07-benchmark-harness-knowledge.md). Read in order.

---

## 1. The provider port you already own — fake now, real later

Phase 1 defined a **port**: an interface the application depends on, with concrete **adapters** behind it (cheap version: Phase-1 knowledge §10.2; structure: §3).

- A **port** here means: "given text plus context, return structured data" — not "talk to OpenAI" and not "run these exact rules".
- An **adapter** is one implementation of that port. `FakeLLMProvider` is the Phase 8 adapter: deterministic rules, zero cost, identical output for identical input.
- Phase 13 adds a real-LLM adapter behind the *same* port. The UI, the use-case, and the tests must not need to change when that swap happens.

That swap-ability is the whole design point:

```text
draft_from_text(text, active_org)
        |
        v
   provider port  ---->  FakeLLMProvider (Phase 8, rules)
        |            \->  RealLLMProvider (Phase 13, env-switched)
        v
   structured draft proposal (lines, category, flags)
```

A **use-case** is one application action ("draft a request from this text") living in `application/` (Phase-1 knowledge §3). `draft_from_text` is such a use-case in `ai_assistant` (plan §3). It calls the port; it never calls a vendor SDK directly.

**Deterministic** means: same input → same output, every time, explainable line by line. The fake adapter is deterministic on purpose — you can debug it, benchmark it (Phase 7), and unit-test it (`need 3 laptops` → line `laptop ×3`).

A real LLM is *not* deterministic in the same way: wording varies, quantities can drift, and it can invent items that do not exist. Phase 8 builds every guardrail (human review, unknown-item flags, one save path) so that Phase 13 only swaps the engine inside the guardrails.

## 2. Extraction — turning free text into request lines

**Extraction** means pulling structured facts out of unstructured text. Here the facts are **request lines**: `(item, quantity)` pairs the human can edit.

Example input: `need 3 laptops and a mouse`.

Example draft output: lines `[laptop ×3, mouse ×1]`, proposed category `IT`.

### 2.1 What the fake extraction rules do

The fake provider's rules are deliberately small and readable:

1. **Normalize** the text first (lowercase, strip punctuation, collapse whitespace; for Persian, the Arabic-script fixes from Phase 3 — Phase-2 knowledge references the same normalization pipeline in plan §2 step 2).
2. **Find quantities** near item names: a number before a noun (`3 laptops`) becomes `quantity=3`.
3. **Find item mentions** by scanning for catalog names and aliases (§3).
4. **Pair them up:** quantity + item → one line. An item mentioned without a quantity defaults to `1` — and the human sees and can fix that default.

### 2.2 What extraction must never do

- It must never invent a quantity that the text did not imply (beyond the visible default of 1).
- It must never create or modify catalog entries. The catalog is owned by `catalog` (plan §3), written by admin commands (Phase 4 pattern), not by a drafting helper.
- It must never save anything (§5).

"Correctly-ish" in the guide's UI test is a feature, not an apology: the fake rules are approximate by design, and the human edit step is the correctness mechanism (guide §6 Q2).

## 3. Catalog-grounded entity linking — names in text, rows in the database

**Entity linking** means: a phrase in text → a real record in the database. **Catalog-grounded** means the grounding target is the *active organization's* catalog (items table, Phase-2 knowledge §1.2), never a general dictionary and never another org's catalog.

| Text phrase | Matched against | Result |
|---|---|---|
| `laptops`, `laptop` | item name `Laptop` + alias `laptops` | linked line: item id, qty 3 |
| `mouse` | item name `Mouse` | linked line: item id, qty 1 |
| `standing desk` | no item/alias in this org | **unknown-item flag** (§4) |

Key consequences:

- **Aliases matter.** People type plurals, abbreviations, and Persian names. The catalog entry carries the canonical name; known variants are aliases the matcher can use. Adding an alias is catalog data, not new code.
- **Active-org scoping is total.** Extraction runs inside the active organization exactly like every tenant query (Phase-2 knowledge §2). `Facilities` items exist only in the org that defined them; drafting in another org must not link to them.
- **Ambiguity is shown, not guessed.** If one phrase matches two items plausibly, the draft flags it for the human instead of silently picking one. Guessing silently is how wrong purchases get submitted.

A **catalog entry** is one row of the per-org `items` table. A **line** is one `(item-or-free-text, quantity)` entry on the draft request. The link between them is the item's id — tentative until the human saves (§5).

## 4. Unknown-item flagging — gaps stay visible

An **unknown item** is a phrase the text clearly requests but the active org's catalog cannot match. The draft represents it as a **flagged free-text line**: the words the user typed, no item id, visibly marked.

Why flag instead of drop or invent?

- **Drop** loses the user's intent silently — they asked for it, the draft pretends they didn't.
- **Invent** (auto-create a catalog item, or attach a similar-sounding item) writes false data. A request for a `standing desk` must not become `desk lamp ×1`.
- **Flag** keeps the intent, shows the gap, and lets the human decide: pick the right catalog item, ask an admin to add one, or keep the free-text line (Phase 5 requests support free-text lines for exactly this).

Flagging is also a **confidence** signal. Confidence here just means "how sure is the matcher?" A linked alias match is high confidence; an unknown phrase is zero. The UI presents guesses as guesses — never dressed up as facts.

This rule protects the Phase 8 done-when directly: *unknowns are flagged free-text lines — never silently added to catalog or invented* (guide §5).

## 5. Classification — proposing a category

**Classification** means assigning a label to text: here, proposing which per-org **category** (IT / Support / General / custom, Phase-2 knowledge §1.2) the draft belongs to.

The fake provider classifies with simple, inspectable rules, for example:

- Lines linked to items commonly used by IT → propose `IT`.
- Words like `repair`, `support`, `ticket` → propose `Support`.
- Nothing matches → propose `General` (or leave unproposed) and let the human pick.

Category is not decoration in PurchaseFlow — it decides the workflow. At submit time (Phase 5), the request's `(organization, category)` resolves to exactly one active `WorkflowVersion` via `WorkflowAssignment` (plan §1). A wrong proposal is cheap to fix in a draft; a wrong category at submit pins the wrong workflow.

So classification output is a **proposal** with the same status as extraction: visible, editable, never persisted by the provider (§6).

```mermaid
flowchart LR
  T[Free text<br/>EN or FA] --> N[Normalize]
  N --> E[Extract + link<br/>active-org catalog]
  E --> U{Every phrase<br/>linked?}
  U -->|yes| D[Draft lines]
  U -->|no| F[Draft lines +<br/>flagged unknown lines]
  D --> C[Propose category]
  F --> C
  C --> H[Human edits draft form]
  H --> S[Save via Phase 5 flow only]
```

## 6. The draft-vs-save boundary — AI proposes, human and Phase 5 dispose

This is the most important idea in Phase 8, and it is the global rule from plan §5 applied to drafting: **the LLM (fake or real) never executes; every AI output is a proposal.**

- A **draft** is unsaved, editable form state. It persists nothing. Abandoning it costs nothing.
- **Save** is the Phase 5 use-case: tenancy checks, category validation, catalog rules, status `draft`. It is the *only* persistence path.
- **Submit** is a further, separate human act (Phase 5/6): it pins the workflow version. Drafting must never auto-submit.

Why force one save path? Because every invariant lives there: active-org derivation (never trust a client-sent org id — Phase-2 knowledge §2), catalog membership, and later workflow pinning. A second "AI save" path would fork all of them (guide §6 Q1).

The human loop is therefore:

1. User describes the request (typed command, guide §3 step 2).
2. Provider proposes lines, category, and flags.
3. Human edits freely — fix quantities, resolve unknowns, change category.
4. Human saves through the Phase 5 form. Only now does anything persist.

The same boundary pattern recurs: Phase 12 ops apply to a draft copy, never production; Phase 13 LLM output re-enters resolution + RBAC + confirmation. Learn it here, where the stakes are lowest.

## 7. Nonsense in, clarifications out

**Nonsense handling** means: when extraction finds nothing usable, the answer is a clarification ("I couldn't find items in that text — try naming items and quantities"), not an empty or corrupt draft.

The fake provider makes this easy to test deterministically: zero linked lines and zero plausible unknowns → clarification response. A corrupt draft would be worse than none: it carries no signal, yet looks like a real request the human might save by reflex.

This matches the router discipline from Phase 3 (deterministic clarification, never a guess — plan §2 step 2) and the guide's done-when: *nonsense → clarifications, no corrupt draft* (§4 step 3 of the guide).

## 8. Benchmarks through the same interface

Phase 7 seeded `item_extraction` and `classification` suites (golden JSONL datasets scored by a runner). Phase 8's done-when is: *extraction/classification suites pass through the same interface the UI uses* (plan §4 Phase 8).

That sentence is the port idea from §1, applied to testing:

- The suite calls `draft_from_text` exactly as the UI does — same input shape, same structured output.
- If the UI needed a special "draft mode" shortcut, the benchmark would be measuring a fiction.
- Breaking a fake rule (say, alias matching) should drop the suite score *and* visibly degrade the UI draft — one behavior, two views.

When Phase 13 swaps in the real adapter, the same suites score it. That is how you will *know* the real LLM drafts better (or worse) instead of hoping.

## 9. Pitfalls expanded (guide §7, with the mechanism)

- **Letting the provider write records.** The moment extraction persists a line, review becomes archaeology: the human must undo a fact instead of editing a proposal. Fix: provider returns data; only the Phase 5 save writes (§6).
- **Cross-org catalog search.** Linking to another org's item leaks that org's catalog *and* creates a line pointing outside the tenant. Fix: matcher input is active-org items only (Phase-2 knowledge §2).
- **Inventing items for unknowns.** Auto-creating catalog rows pollutes the catalog with typos (`laptopp`) and fake stock expectations. Fix: flagged free-text lines (§4).
- **Hiding uncertainty.** Presenting a guessed category or default quantity as settled fact removes the human's chance to correct cheap mistakes. Fix: proposals and flags are visibly labeled.
- **Welding draft logic to the fake provider.** If `draft_from_text` contains fake-specific rules inline, Phase 13 becomes a rewrite. Fix: rules live in the adapter behind the port (§1).
- **Auto-submit after save.** Collapses three human decisions (edit, save, submit) into one accidental click, and pins a workflow version for a request nobody reviewed. Explicitly out of scope (guide §2).

## 10. Glossary

| Term | One-line meaning |
|---|---|
| Port / adapter | Interface the app depends on / one concrete implementation behind it (fake now, real Phase 13) |
| Deterministic | Same input always produces the same, explainable output |
| Extraction | Pulling structured lines (`item × qty`) out of free text |
| Entity linking | Matching a phrase in text to a real database record |
| Catalog-grounded | Matching only against the active org's catalog entries |
| Alias | An alternative name (plural, abbreviation, Persian) mapped to one catalog item |
| Unknown item | Requested phrase with no catalog match; shown as a flagged free-text line |
| Classification | Proposing a category label for the draft |
| Draft vs save | Unsaved editable proposal vs the single Phase-5 persistence act |
| Proposal-only | AI output may suggest; only human-confirmed Phase-5 flow persists |

**Next step:** the hands-on sequence — `draft_from_text` use-case, "Describe your request" entry, human edit loop — is in [`phase-08-ai-request-drafting.md`](phase-08-ai-request-drafting.md) §3–§5.
