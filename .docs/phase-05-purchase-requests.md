# Phase 5 — Purchase Requests (Manual Form, Org-Scoped)

> **Goal in one sentence:** Employees create org-scoped purchase requests against their organization's catalog and categories; submitting resolves and pins that org×category's assigned workflow version.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 5. Requires Phases 2–4 done.
>
> **Knowledge companion:** background concepts for this phase — draft→`in_flow` lifecycle, context-derived tenancy (never client-sent `org_id`), category and workflow-assignment resolution at submit, submit preview and the no-assignment blocker, version pinning and snapshot, catalog-bound lines — are taught in [`phase-05-purchase-requests-knowledge.md`](phase-05-purchase-requests-knowledge.md). Read it before building the create/submit flow.

---

## 1. Concepts you are learning in this phase

### 1.1 Context-derived tenancy

The active organization comes from server-side context (current person's assignments), **never a client-sent `org_id`**. A request created in Org1 cannot be read from Org2 — cross-org access by id returns 404 in tests.

### 1.2 Assignment resolution at submit

Submit resolves `(organization × category) → workflow_version`, shows it in a preview, and **pins** `workflow_version_id` + assignment snapshot on the request. No assignment → submit blocked with an admin-action message. Phase 6 replaces the no-op advancement with real engine execution.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Pin version at submit | In-flight requests finish under the rules they started with | Pointing requests at a mutable “current” workflow |
| Catalog-bound lines | Lines reference the org's items (qty, reason, urgency) | Free-text item names silently becoming stock |
| Draft → `in_flow` | Draft edits freely; submit is the commitment point | Mutating a submitted request's workflow |

---

## 2. Where this phase sits

- **Depends on:** Phase 2 (orgs, categories, catalog skeleton, workflow assignments), Phase 4 (write-command discipline — form submits emit typed commands per the UI invariant).
- **Unlocks:** Phase 6 workflow engine executes pinned versions; Phase 8 AI drafting prefills this same form.
- **Out of scope:** engine advancement (Phase 6), AI drafting (Phase 8), stock issue/receive (Phase 14).

Module: `backend/app/requests/` (purchase requests + lines) per plan §3.

---

## 3. What you will build

1. **Create flow:** active org fixed from context; category select from the org's categories; lines against the org catalog; reason/urgency; status `draft`.
2. **List + detail:** mine/org-scoped lists and detail view, all through chat commands (UI invariant).
3. **Submit preview:** resolved workflow name/version for the request's org×category; blocked with admin-action message when no assignment exists.
4. **Submit:** flips status to `in_flow`, pins `workflow_version_id` and `workflow_assignment_id` snapshot (advancement is a no-op until Phase 6).

---

## 4. UI test (exact script)

1. In Org1, create an IT request → submit preview names **Org1's** IT workflow.
2. Switch to Org2 (as a member there), create the same IT request → preview names **Org2's different** IT version.
3. Org2's custom “Facilities” category is requestable only in Org2.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Cross-org request access by id → 404 in automated tests.
- [ ] Submit preview shows the correct per-org workflow name/version; missing assignment blocks submit.
- [ ] Submitted request carries pinned version + assignment snapshot; draft edits do not.
- [ ] Close the phase: tick Phase 5 in `README.md`, learning-log paragraph, commit naming Phase 5.

## 6. Comprehension check

<details>
<summary>1. Why pin the version instead of referencing the workflow?</summary>

Versions are immutable and requests outlive republishes. Pinning guarantees the request completes under its starting rules even if the org is later reassigned (proven in Phase 11).
</details>

<details>
<summary>2. Why must the client never send `org_id`?</summary>

Client input is untrusted; server-side context from assignments is the only trustworthy scope. This is the tenancy invariant (`.docs/purchaseflow-plan.md` §5).
</details>

## 7. Common pitfalls

- **Trusting a form org field:** derive org from context; ignore/reject client-sent org ids.
- **Resolving workflow at create instead of submit:** resolution/pinning happens at submit, when the commitment is made.
- **Building draft editing after submit:** drafts are editable; `in_flow` requests are engine-driven.

## 8. Next phase preview — Phase 6

Workflow engine v1: linear execution of the assigned version, inbox, and stepper. See [`phase-06-workflow-engine-v1.md`](phase-06-workflow-engine-v1.md).
