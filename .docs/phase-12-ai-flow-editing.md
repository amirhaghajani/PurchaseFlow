# Phase 12 — AI Flow Editing via Chat (Fake Parser): Proposal → Diff → Publish

> **Goal in one sentence:** “Add CTO approval for purchases over 500M on the IT flow” becomes a validated draft + graph diff preview via a fake parser — published only through Phase 11's path, never by the AI directly.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 12. Requires Phases 7 and 11 done.
>
> **Knowledge companion:** background concepts for this phase — NL→structured graph ops with a fake rule parser, proposal→validate→policy→diff→confirm→publish pipeline, pre-parse RBAC, policy-as-code (protected approvals, immutable start/end), diff preview semantics, safety refusals — are taught in [`phase-12-ai-flow-editing-knowledge.md`](phase-12-ai-flow-editing-knowledge.md). Read it before writing `propose_flow_edit`.

---

## 1. Concepts you are learning in this phase

### 1.1 Natural language → structured graph ops

`propose_flow_edit(command, workflow_version)` (fake rule-parser this phase) emits structured operations — `insert_node`, `remove_node`, `set_condition`, `change_role` — applied to a **draft copy**. The AI proposes ops; it never mutates production.

### 1.2 Policy-as-code + diff preview

Validator (Phase 11) + policy rules run before anything is publishable: start/end immutable, last pre-purchase approval cannot be removed, only workflow owners / `platform_admin`. The UI shows a **graph diff** (added/changed/removed highlights) so the human approves exactly what changes.

```mermaid
flowchart LR
  A[Chat command] --> B[Fake parser<br/>structured ops]
  B --> C[Draft copy]
  C --> D[Validator + policy]
  D -->|blocked| E[Refusal with reasons]
  D -->|ok| F[Diff preview]
  F -->|Publish clicked| G[Phase 11 publish path]
```

---

## 2. Where this phase sits

- **Depends on:** Phase 11 (editor, validator, publish path — the only way to publish), Phase 7 (`flow_edit` suite seeded in advance for exactly this).
- **Unlocks:** Phase 13 swaps the fake parser for a real LLM behind `ai_assistant` port — UI, policy, and publish path unchanged.
- **Out of scope:** real LLM parsing (Phase 13), direct graph mutation, removing mandatory approvals.

---

## 3. What you will build

1. **`propose_flow_edit` fake parser:** deterministic rule-parser mapping known phrasings to ops (`insert_node`, `remove_node`, `set_condition`, `change_role`).
2. **Draft application:** ops apply to a draft clone only; validator + policy rules gate it (immutable start/end, protected approvals, owner/platform_admin only).
3. **Proposal card + diff preview** in chat/left workspace: added/changed/removed highlights over the Phase 9 renderer.
4. **Publish via Phase 11 only** — assignment still points at the old version until explicit upgrade (Phase 11 `assign_workflow`).

---

## 4. UI test (exact script)

1. As admin: “Add CTO approval for purchases over 500M on the IT flow” → diff preview → Publish → assignment still on old version until explicit upgrade (show both states).
2. “Remove all approvals” → policy refusal, graph unchanged.
3. As a plain member → refused before parsing.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] `flow_edit` suite (Phase 7) scores the fake parser on the Benchmarks workspace answer.
- [ ] Forbidden edits (remove mandatory approvals, member attempts) are refused with reasons; production graph untouched.
- [ ] Publish exists only through the Phase 11 path; no AI-direct mutation anywhere.
- [ ] Close the phase: tick Phase 12 in `README.md`, learning-log paragraph, commit naming Phase 12.

## 6. Comprehension check

<details>
<summary>1. Why apply ops to a draft copy first?</summary>

The proposal must be validatable and diffable before it can influence anything. Drafts are disposable; published versions are not.
</details>

<details>
<summary>2. Why is permission checked pre-parse for members?</summary>

Fail fast and leak nothing: unauthorized users get a refusal without the system even interpreting their edit request.
</details>

## 7. Common pitfalls

- **Letting the parser write the published graph:** ops → draft → validate → diff → human Publish. No shortcuts.
- **Policy in the prompt/parser only:** policy is backend code (validator + rules), identical for manual and AI edits.
- **Publishing without assignment clarity:** show both states — published version vs assigned version — in the UI test.

## 8. Next phase preview — Phase 13

Real LLM provider + LLM fallback routing + safety suite, env-switched. See [`phase-13-real-llm-fallback.md`](phase-13-real-llm-fallback.md).
