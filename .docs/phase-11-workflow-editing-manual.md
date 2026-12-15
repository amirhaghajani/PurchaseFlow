# Phase 11 — Workflow Editing (Manual) + Assignment Management Commands

> **Goal in one sentence:** Humans can safely edit flows — clone to draft, edit nodes with live preview, validate, publish a new immutable version — and explicitly reassign an org×category to it via a confirmed chat command.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 11. Requires Phases 9 and 10 done.
>
> **Knowledge companion:** background concepts for this phase — draft/published lifecycle and published-version immutability, clone-to-draft, six node-type editor fields, domain graph validation rules, publish ≠ assign, explicit assignment upgrade, pinning test — are taught in [`phase-11-workflow-editing-manual-knowledge.md`](phase-11-workflow-editing-manual-knowledge.md). Read it before building the editor.

---

## 1. Concepts you are learning in this phase

### 1.1 Draft / published lifecycle

Published `WorkflowVersion`s are immutable. Editing clones to a **draft**; publish creates a new version. Publishing never changes any organization — **assignment upgrade is explicit** (`WorkflowAssignment` re-pointed by a separate, confirmed act), and in-flight requests stay pinned to their version.

### 1.2 Domain graph validation

The validator enforces structure in the domain layer: single start/end, reachability, no orphans, approval roles present, condition branches complete. Invalid graphs cannot publish — errors are listed, not swallowed.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Publish ≠ reassign | Governance: changing a template must not silently change tenants | Auto-upgrading orgs on publish |
| Validator in domain (not UI) | Chat/AI editing (Phase 12) reuses the same rules | Frontend-only “validation” |
| Assignment history retained | Who ran which version, when — audit | Overwriting the assignment row |

---

## 2. Where this phase sits

- **Depends on:** Phase 9 (renderer for live preview), Phase 10 (v2 graphs to clone/edit), Phase 4 (confirmation + RBAC pattern for `assign_workflow`).
- **Unlocks:** Phase 12 AI flow editing (proposals publish through this exact path only); Phase 17+ events for assignments if needed.
- **Out of scope:** AI parsing of edits (Phase 12), unversioned/in-place graph mutation (forever).

Split point: **editor first, chat assignment second**. The manual editor remains as fallback alongside chat editing in later phases.

---

## 3. What you will build

1. **Draft clone + node-list editor:** six node types with role/title/condition fields; live graph preview from Phase 9's renderer.
2. **Domain validator:** single start/end, reachability, no orphans, approval roles present, condition branches complete — with listed errors.
3. **Publish:** new immutable version from a valid draft.
4. **`assign_workflow` chat intent** (+ `show_assignments` read intent): confirmation + RBAC gated (platform_admin for global workflows, org_admin for own), registered like every other intent.
5. **Pinning guarantee:** in-flight requests keep their version across publish + reassign.

---

## 4. UI test (exact script)

1. Clone Org1 IT v2 → draft, raise the amount threshold → publish v3 → **nothing changes for orgs** yet.
2. Chat `assign_workflow` Org1 IT → v3 with confirm card → new requests use v3; the in-flight request stays on v2.
3. Try publishing an invalid graph (orphan node) → blocked with listed errors.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Pinning test passes: in-flight unaffected by publish + reassign.
- [ ] Validator rejects orphan/no-start/incomplete-branch graphs with specific errors.
- [ ] `assign_workflow` requires confirmation + permission; assignment history retained.
- [ ] Close the phase: tick Phase 11 in `README.md`, learning-log paragraph, commit naming Phase 11.

## 6. Comprehension check

<details>
<summary>1. Why separate publish from assign?</summary>

Publishing creates supply; assigning changes a tenant's production rules. Both are governance acts, performed by possibly different people at different times.
</details>

<details>
<summary>2. Why must the validator live in the domain layer?</summary>

Phase 12's AI proposals and the manual editor must pass identical rules — one validator, no UI-only checks to bypass.
</details>

## 7. Common pitfalls

- **Editing a published version in place:** always clone-to-draft; published means immutable.
- **Auto-reassigning on publish:** explicitly forbidden — the UI test asserts nothing changes until assignment.
- **Editor state as backend state:** unsaved arrangements are local UI state (the one sanctioned exception); persist only via Publish/commands.

## 8. Next phase preview — Phase 12

AI flow editing via chat (fake parser): proposal → validated draft → diff preview → publish through Phase 11's path. See [`phase-12-ai-flow-editing.md`](phase-12-ai-flow-editing.md).
