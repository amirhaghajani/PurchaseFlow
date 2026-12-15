# Phase 8 — AI-Assisted Request Drafting (Fake Provider, Manual Confirmation Preserved)

> **Goal in one sentence:** Free text (“need 3 laptops and a mouse”) becomes a prefilled, editable draft via the fake provider — the human still reviews and saves through the Phase 5 flow, and unknown items are flagged, never invented.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 8. Requires Phases 5 and 7 done.
>
> **Knowledge companion:** background concepts for this phase — fake-provider extraction/classification rules, catalog-grounded entity linking, unknown-item flagging, draft-vs-save boundary, provider port reuse (deterministic fake vs real LLM later) — are taught in [`phase-08-ai-request-drafting-knowledge.md`](phase-08-ai-request-drafting-knowledge.md). Read it before building `draft_from_text`.

---

## 1. Concepts you are learning in this phase

### 1.1 Drafter/saver boundary

The AI side **proposes** (extraction + category); the deterministic saver (Phase 5 request creation) **persists** — only after human review/edit. This is the global rule “AI proposes, backend + human dispose” applied to drafting.

### 1.2 Catalog-grounded extraction

Extraction matches item names/aliases against the **active org's catalog**. Unknown items become flagged free-text lines for the human to resolve — the provider must never invent catalog entries or quantities.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Proposal-only drafting | Wrong guesses are cheap; wrong writes are not | Auto-saving drafts as submitted requests |
| Unknown-item flagging | Gaps stay visible for human correction | Silent hallucinated lines |
| Same interface, fake now / real later | Phase 13 swaps the adapter, UI unchanged | Draft logic welded to the fake provider |

---

## 2. Where this phase sits

- **Depends on:** Phase 5 (manual request form + save path), Phase 7 (extraction/classification suites + fake intelligence).
- **Unlocks:** Phase 13 real-provider drafting behind the same port; benchmark suites score the real thing.
- **Out of scope:** real LLM (Phase 13), auto-submit, cross-org catalog search.

Build surface: `draft_from_text` in `ai_assistant` (plan §3) + the Phase 5 form prefill.

---

## 3. What you will build

1. **`draft_from_text` use-case:** fake provider extracts lines (catalog name/alias + quantity) in the active org, proposes a category, flags unknown items as free-text lines.
2. **“Describe your request” entry:** posts a typed command; the answer pre-fills the Phase 5 draft form (lines, category proposal, flags visible).
3. **Human loop preserved:** edit anything, then save via the existing Phase 5 flow only.
4. **Nonsense handling:** clarifications instead of a corrupt draft.

---

## 4. UI test (exact script)

1. Paste an English request text → draft prefilled correctly-ish, unknowns flagged; edit and save works.
2. Paste a Persian request text → same behavior.
3. Paste nonsense → clarifications, no corrupt draft created.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Extraction/classification suites (Phase 7) pass through the same interface the UI uses.
- [ ] Unknown items are flagged free-text lines — never silently added to catalog or invented.
- [ ] Saving still goes through Phase 5 only; drafts are never auto-submitted.
- [ ] Close the phase: tick Phase 8 in `README.md`, learning-log paragraph, commit naming Phase 8.

## 6. Comprehension check

<details>
<summary>1. Why force saves through the Phase 5 flow?</summary>

One validated persistence path (tenancy, pinning, catalog rules). A separate AI save path would fork every invariant.
</details>

<details>
<summary>2. What does “correctly-ish” protect against?</summary>

Fake extraction is approximate by design; the human-in-the-loop edit step is the correctness mechanism, with flagged unknowns making uncertainty explicit.
</details>

## 7. Common pitfalls

- **Letting the provider write records:** proposal only — the form + Confirm owns persistence.
- **Searching other orgs' catalogs:** extraction is active-org scoped like everything else.
- **Hiding low-confidence guesses:** flag unknowns visibly; never present guesses as facts.

## 8. Next phase preview — Phase 9

Flow graph visualization: React Flow canvas, library/version picker, assignment chips, request overlays. See [`phase-09-flow-visualization.md`](phase-09-flow-visualization.md).
