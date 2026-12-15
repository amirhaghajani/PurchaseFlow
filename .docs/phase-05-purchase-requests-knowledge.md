# Phase 5 Knowledge — Purchase Requests, Context Tenancy, Submit Resolution & Version Pinning

> **Purpose:** the background knowledge Phase 5 assumes. The *build instructions and UI test* live in [`phase-05-purchase-requests.md`](phase-05-purchase-requests.md); this file teaches the concepts behind them — the draft→submit lifecycle, context-derived tenancy, category and workflow-assignment resolution at submit, version pinning, and catalog-bound lines.
>
> Prerequisites: previous phase knowledge in [`phase-04-command-engine-write-knowledge.md`](phase-04-command-engine-write-knowledge.md) (confirmed writes, scoped RBAC), plus [`phase-02-multi-org-foundation-knowledge.md`](phase-02-multi-org-foundation-knowledge.md) §1–§2 (categories, catalog, workflow assignments) and [`phase-03-command-engine-read-knowledge.md`](phase-03-command-engine-read-knowledge.md) (chat-only execution). Read in order.

---

## 1. The PurchaseRequest lifecycle — draft, then submit is the commitment

A **PurchaseRequest** (plan §1) is one employee's ask to buy: requester **Person**, organization, unit (requester's primary assignment unit), **Category** (per-org request type: IT/Support/General, or Org2's custom Facilities), lines (item, quantity), reason, urgency, status, and the pinned workflow version (§4).

Its lifecycle has one sharp edge — **submit**:

```mermaid
stateDiagram-v2
  [*] --> draft : create (org from context)
  draft --> draft : edit freely (lines, category, reason)
  draft --> in_flow : submit (resolve + pin workflow)
  in_flow --> [*] : Phase 6 engine drives it
```

A **draft** is private, editable scratch state: category and lines can change any number of times. **Submit** is the *commitment point* — the moment the request leaves the author's hands and enters a workflow. After submit, the request is engine-driven (Phase 6): its category, lines and pinned version (§4) are fixed inputs, not editable fields. Building "edit after submit" UI is the pitfall the guide names (§5/§7): there is nothing legitimate to edit there.

## 2. Context-derived tenancy — the org comes from the server, never the form

**Context-derived tenancy** (P02 knowledge §2/§6) means the active organization is derived server-side from the current person's assignments (the `CurrentContext` object), and the client never gets to declare it. The create form therefore has **no org field to trust**: any `org_id` a client posts is ignored or rejected, because client input is untrusted (plan §5 tenancy invariant).

Consequences, all testable: a request created while Sara acts in Org1 carries `organization_id = Org1` no matter what the payload claims; the same request id fetched under Org2 context returns **404, not 403** (P02 knowledge §2 rule 2 — 403 would confirm the record exists in another tenant); lists ("mine", org-scoped) are filtered by that same derived org in the repository, not by a frontend filter.

Form submits still obey the UI invariant (plan §0/§5): creating/submitting a request emits a typed command through `ChatRouter` — the draft form is the one local-state exception's neighbour (§1 draft edits), but *saving and submitting* are commands, exactly like Phase 4 writes.

## 3. Assignment resolution at submit — finding the workflow, or blocking honestly

A **WorkflowAssignment** binds `(organization_id, category_id) → workflow_version_id`, exactly one active row per slot, history retained (P02 knowledge §1.2, plan §1). At submit the engine resolves that binding for the request's org×category and shows a **preview**: "this will enter *IT Purchase Flow v2* (Org1's binding)".

```text
draft (Org1, category=IT)
   │
   ▼ submit
resolve (Org1 × IT) ─▶ active WorkflowAssignment ─▶ workflow name + version  (preview)
                     └─▶ none found ─▶ BLOCKED: "no workflow assigned — ask an org_admin"
```

**No assignment → submit blocked**, with an admin-action message. This is a deliberate, explicit error (P01 knowledge §1.1): silently falling back to some other org's workflow — or to no workflow — would either leak tenancy or strand the request. The fix is an explicit admin act (assign a workflow, Phase 11), not a code fallback. Note the deliberate seed divergence (P02 knowledge §7): Org1-IT and Org2-IT bind to *different* versions, so the preview visibly differs per org in the UI test (guide §4).

## 4. Version pinning — the request photographs its rules at submit

A **WorkflowVersion** is an immutable graph (`nodes`/`edges` JSONB, P02 knowledge §7); publishing a new version never edits an old one. **Pinning** means submit copies two references onto the request: `workflow_version_id` (the exact graph it will run under) and `workflow_assignment_id` (a snapshot of which binding resolved it).

Why pin instead of referencing "the workflow"? Requests outlive republishes and reassignments: if Org1 reassigns IT from v2 to v3 next month, in-flight requests must still finish under v2 — the rules they were submitted under. Pointing at a mutable "current" pointer would silently change a running request's approvers (guide §7 pitfall). Phase 11 formalizes the test (publish + reassign → in-flight unchanged); Phase 5 builds the mechanism. Drafts carry **no** pin (§1): pinning happens at submit, when the commitment is made — resolving at create would pin a moving target.

## 5. Lines vs catalog — quantities against real items, not free text

Each request **line** is `(item, quantity)` where `item` is a row of the organization's catalog (P02 knowledge §1.2: per-org `items`, stock per warehouse/item). **Catalog-bound** means the form offers only the active org's items; a line referencing another org's item id resolves to 404 (§2), and free-text names never silently become stock items.

Phase 5 validates the *shape* — item exists in this org, quantity is a positive number (amounts are `Decimal` IRR per plan §5; thresholds live in workflow graphs, never global settings) — but does not move stock: receiving/issuing stock is Phase 14. Free-text → catalog matching is Phase 8's AI drafting job, which prefills this same form; it must still pass through these same validations.

## 6. List and detail — org-scoped reads through chat

**List** ("my requests", org's requests) and **detail** are read intents in the Phase 3 sense: typed commands through `ChatRouter`, answered in left-workspace tabs (P03 knowledge §7), RBAC-gated (§2). Both are scoped by the derived org — "mine" additionally by `requester = current person`. Detail shows draft status + editable form (§1) or, after submit, the resolved workflow name/version (§3–§4) — the preview's permanent record. There is no separate requests REST surface for the frontend (plan §5).

## 7. Why resolve at submit, not at create — the timing rule

Resolution timing is a correctness choice, not a detail. Between draft creation and submit, an admin may (re)assign the org×category workflow (§3); the request must enter the workflow in force *when submitted*, because that is when the commitment — and the pin (§4) — happens. Resolving at create would either pin stale rules or need re-resolution anyway. Submit-time resolution also gives one honest preview moment: the user sees exactly what they are committing to, or the blocker message, before the status flips to `in_flow`.

## 8. Testing tenancy and pinning — the done-when, made concrete

Phase 5 is done when (guide §5): cross-org request-by-id returns 404; submit preview shows the correct per-org workflow (Org1-IT ≠ Org2-IT); missing assignment blocks submit; a submitted request carries pin + snapshot while a draft carries neither. The test shape matches P02 knowledge §9: parametrize the cross-org 404 over every request query path (get, list-contains, submit), so a new path added later inherits the test. Also assert the §2 rule directly: a create payload carrying a foreign `org_id` still lands in the context org.

## 9. Worked example — one IT request, two organizations, two pins

Sara holds Org1 and Org2 assignments (P02 knowledge §7). The same shopping list submitted under each context produces visibly different pins — the UI test (guide §4) in table form:

| Step | Acting in Org1 | Acting in Org2 |
|---|---|---|
| Create draft | category `IT` (Org1 categories), Org1 catalog lines, qty/reason/urgency | category `IT`, Org2 catalog lines |
| Try fetching the other org's draft by id | 404 under Org2 context | 404 under Org1 context |
| Submit preview | "IT Purchase Flow v2 — assigned to Nikan (Org1) × IT" | Org2's different IT version name/version |
| After submit | `organization_id=Org1`, `workflow_version_id=<Org1-IT v…>`, assignment snapshot set, status `in_flow` | Org2 equivalents |
| Category `Facilities` offered? | No — Org1 has no such category | Yes — Org2 custom category (P02 §1.2) |
| Category exists, no assignment bound | Submit blocked: "ask an org_admin to assign a workflow" (§3) | Same rule |

Note what does **not** differ: Sara is one global Person (§2), the lifecycle is identical (§1), and the pin mechanism is identical (§4) — only the resolved assignment differs. That is multi-tenancy with divergence, proven by the preview rather than asserted.

## 10. Fields that travel with the request — unit, reason, urgency, amount

Four request fields deserve explicit derivation rules, because each is a place a lazy implementation trusts the client:

- **Unit** — the requester's **primary assignment unit in the active org** (`Assignment.is_primary`, at most one per org per plan §1), derived server-side at create — never a form field. It matters downstream: `direct_manager` approval resolves from this unit's manager (Phase 6). A requester with no assignment in the active org cannot create at all — there is no unit to derive.
- **Reason** — free text the requester writes ("replace the broken laptop dock"); required at submit, stored verbatim, shown to approvers. It is *data*, not a command — it never routes anywhere.
- **Urgency** — a small declared set (e.g. low/normal/high); a value object validated once (P01 knowledge §2.2), never free text. Phase 6+ may surface it in inboxes; Phase 5 only stores and validates it.
- **Amount** — computed from lines × catalog prices as `Decimal` IRR (plan §5) at preview/submit time, never a client-sent total. Later, the graph's `condition{amount > threshold}` reads this stored amount (Phase 10) — so computing it once, server-side, at the pin moment keeps every later decision consistent.

Validation order at submit mirrors §3: org from context (§2) → category belongs to org → lines belong to org catalog (§5) → assignment exists (§3) → pin (§4) → status `in_flow`. Any failure stops the submit with that step's explicit message; nothing half-pins.

### 10.1 Draft editing rules — what may change, and when it stops mattering

- In `draft`, category, lines, reason and urgency may change freely; every save re-validates §5/§10 rules against the **current** context org and catalog (an item discontinued since the draft was opened must fail loudly, not silently submit).
- Changing category in draft changes which assignment §3 will resolve at submit — the preview (§3) always reflects the *latest* draft state.
- Drafts are private to the requester (§6 "mine"); there is no draft-sharing or draft-approval concept in v1.
- Deleting a draft is a local lifecycle end (guide §1: draft exists only pre-commit); a submitted request has no delete path — it ends only via engine outcomes (Phase 6).

### 10.2 What submit freezes — a checklist against the row

At the submit instant, exactly these become fixed inputs for Phase 6: `organization_id` and unit (§10), category (§9), lines with quantities and computed amount (§5, §10), `workflow_version_id` pin + assignment snapshot (§4), and status `in_flow` (§1). Everything else — approver people (§3 of Phase 6 knowledge), step states — is derived later from assignments and the pinned graph. If a later phase seems to need an editable field post-submit, that is a signal the freeze list was wrong in Phase 5 — fix it here, where the commitment point is defined.

### 10.3 Submit validation order — where each failure stops the submit

| # | Check | Failure message shape |
|---|---|---|
| 1 | Context org derivable (requester assigned there) | "you have no assignment in the active organization" |
| 2 | Category ∈ active org's categories | field error on the category select |
| 3 | Every line's item ∈ active org's catalog, qty > 0 | field error naming the offending line |
| 4 | Reason present, urgency in the declared set | field error on that field |
| 5 | Active `WorkflowAssignment` exists for org × category | blocker: "ask an org_admin to assign a workflow" (§3) |
| 6 | Pin version + snapshot, flip to `in_flow` | success answer naming the pinned workflow (§3 preview) |

Checks 1–4 are draft-save validations too (§10.1); check 5 exists **only** at submit, because an unassigned category is a perfectly valid draft — it just cannot enter a flow yet. That asymmetry is intentional: drafts are scratch, submit is commitment (§1).

## 11. Pitfalls expanded

- **Trusting a form org field** → cross-org creation by crafted payload. Derive org from context; ignore/reject client-sent ids (§2).
- **Resolving/pinning at create** → stale or missing pin; drafts must carry neither (§4, §7).
- **Silently falling back when no assignment exists** → request enters the wrong org's workflow or vanishes. Block with admin-action message (§3).
- **Free-text lines becoming catalog items** → phantom stock, broken Phase 10/14 counts. Catalog-bound lines only (§5).
- **Editing a submitted request** (category/lines) → undermines the pin and Phase 6's engine inputs. Drafts edit; `in_flow` does not (§1).
- **Pointing the request at "current workflow"** → republish/reassign rewrites running requests. Pin version + snapshot (§4).
- **Frontend-only org filtering on lists** → ids leak by direct fetch. Repository scoping + 404 (§2, §6).
- **Advancement logic creeping into Phase 5** → Phase 6 owns `advance()`; Phase 5 flips status and pins only.

## 12. Glossary

| Term | One-line meaning |
|---|---|
| PurchaseRequest | Requester + org + unit + category + lines + reason/urgency + pin, one buy ask |
| Draft | Editable, unpinned pre-submit state; submit is the commitment point |
| `in_flow` | Submitted status; engine-driven from here (Phase 6) |
| Context-derived tenancy | Active org derived server-side from assignments; client-sent `org_id` never trusted |
| WorkflowAssignment | `(org × category) → workflow_version`, exactly one active per slot |
| Submit preview | Resolved workflow name/version shown before pinning; blocker if none exists |
| Pinning | Copying `workflow_version_id` + assignment snapshot onto the request at submit |
| Catalog-bound line | `(item, qty)` referencing this org's catalog item — never free text |

**Next step:** the hands-on sequence — create/list/detail as drafts, submit preview with the no-assignment blocker, pinning on submit — is in [`phase-05-purchase-requests.md`](phase-05-purchase-requests.md) §3–§5.
