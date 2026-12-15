# Phase 11 Knowledge — Workflow Editing: Draft/Publish Lifecycle, Validation, Assignment Upgrade

> **Purpose:** the background knowledge Phase 11 assumes. The *build instructions and UI test* live in [`phase-11-workflow-editing-manual.md`](phase-11-workflow-editing-manual.md); this file teaches the draft/published lifecycle, published-version immutability, clone-to-draft, the six node types' editor fields, domain graph validation, and explicit assignment upgrade with pinning.
>
> Prerequisites: Phase 10 knowledge (branches, conditions, category-scoped approval) in [`phase-10-branches-conditions-stock-knowledge.md`](phase-10-branches-conditions-stock-knowledge.md). Read in order.

---

## 1. Draft vs published — two states, one drawn line

A `WorkflowVersion` has exactly two meaningful **states** (plan §1): `draft` and `published`.

| State | Editable? | Runs live requests? | Meaning |
|---|---|---|---|
| `draft` | Yes — freely | No | A working copy under construction |
| `published` | **Never** | Only via `WorkflowAssignment` | Frozen production rules |

**Immutable** means: once published, the `nodes[]`/`edges[]` JSON never changes — not by an editor, not by an admin command, not by a database tweak done casually. The *only* way to change production behavior is to publish a *new* version (§3).

Why freeze? Because requests pin versions (Phase 6/10). If a published graph could mutate, every in-flight request's meaning would mutate with it — approvers appearing or vanishing mid-flight — and history (StepInstances referencing node ids) would point at steps that no longer exist.

This is a **lifecycle**: draft → (validate) → published → (referenced by assignments) → (superseded by newer assignments, but still existing forever for pinned requests). Drafts are cheap and disposable; published versions are permanent records.

## 2. Clone-to-draft — how editing starts without touching production

**Clone** means: copy a published version's graph into a new `draft` row. Cloning is the *only* entry point to editing:

```text
published v2 ──clone──> draft (copy of v2 graph) ──edit──> draft'
draft' ──validate+publish──> published v3 ──assign──> Org1·IT
```

- The clone gets a new identity (new version row); the source published row is byte-identical afterwards.
- Editors work on the draft: node-list editing (§4) plus live preview (Phase 9 renderer, pure function of `(version, instances)` with empty instances).
- Discarding a draft loses nothing — delete it or leave it; production never noticed it existed.
- Multiple drafts can clone the same published version (competing proposals); publishing is what promotes one of them — and publish never reassigns anything (§5).

Clone-to-draft is also the mechanism Phase 12's AI proposals use: ops apply to a draft copy (Phase-12 knowledge), never to the published source.

## 3. Publish creates supply — assignment creates effect

**Publish** means: validate a draft (§6), then stamp it `published` as a new immutable version. Publishing answers "this graph is now available".

**Assignment** is separate: a `WorkflowAssignment` re-points one `(organization × category)` slot at a version. Assignment answers "this org now *runs* this graph for new requests".

| Act | Changes | Affects live requests? |
|---|---|---|
| Publish v3 | Adds an available version | **No** — nothing runs differently |
| Assign Org1·IT → v3 | Future submits in Org1-IT pin v3 | **No** — in-flight stay pinned (§7) |
| Edit a published row | (Forbidden) | Would corrupt pinning — never allowed |

Keeping publish ≠ assign is **governance**: possibly different people, at different times, with different blast radii. A template author in the library must not silently change every tenant's production rules by pressing Publish (guide §1.2, §6 Q1). Both acts are explicit, audited, and reversible (re-point the assignment back; the version itself remains).

## 4. The six node types and their editor fields

The editor edits only the six FlowNode types (plan §1). Each type has fixed **fields** (the editable slots on a node):

| Type | Editor fields | Example |
|---|---|---|
| `start` | none (single, immutable in place) | entry point of the graph |
| `approval` | `role` | `approval{role: cto}` |
| `expert_review` | `role`, `outcome` ∈ {`in_stock`, must-buy} | `expert_review{expert, in_stock}` |
| `condition` | `field`, `op`, `value` | `condition{amount, >, 500000000}` |
| `notify` | `role`, `message` | `notify{procurement, "…please purchase…"}` |
| `end` | `result` | `end{purchase_requested}` / `end{rejected}` / `end{fulfilled}` |

Editing a node means editing its fields and the edges around it — there are no other knobs. In particular:

- Thresholds are edited as the condition node's `value` (§5 of Phase-10 knowledge).
- Roles are edited as `role` strings resolved at runtime from assignments (plan §1) — the editor picks from known roles; a typo'd role is exactly what validation (§6) catches.
- **Edges** (in the editor's list view) connect nodes; conditional edges (e.g. condition true/false outcomes, review outcomes) are how branches are expressed. An edge pointing nowhere valid is an orphan problem for the validator.

Unsaved editor arrangements are frontend local state (plan §5 exception, Phase-9 knowledge §7) — clicking Publish (a command with confirmation) is what persists. The manual editor remains the permanent fallback alongside chat/AI editing (guide §2).

## 5. Raising a threshold — the guided example, end to end

The guide's UI test (§4) is the whole lifecycle in one story:

1. Clone Org1's IT v2 → draft (v2 published row untouched).
2. In the draft, raise the amount condition's `value` (e.g. 500M → 800M).
3. Validate + publish → new immutable v3 exists. **Nothing changes for any org yet** — Org1-IT still runs v2.
4. Chat `assign_workflow` Org1·IT → v3, confirm the card (RBAC-gated, §7).
5. New Org1-IT submits pin v3 (new threshold); the request already in flight stays on v2, with its CTA step states intact (§7).

Every clause of that story exercises one rule from §1–§3. If step 3 changed live behavior, the lifecycle is broken.

## 6. Domain graph validation — structural rules, enforced once, in the domain

**Validation** means checking the draft graph against structural rules before publish is allowed. The Phase 11 validator lives in the **domain layer** (`workflow/` domain, plan §3) — pure rules over nodes/edges, zero framework imports (Phase-1 knowledge §2.3) — for one decisive reason: *every* editor must obey identical rules. Manual editor, Phase 12 AI proposals, tests. A UI-only check could be bypassed by any other path (guide §6 Q2).

The rules (guide §3 step 2):

| Rule | Meaning | Failure example |
|---|---|---|
| Single `start` | Exactly one start node | Two starts, or none — engine cannot begin |
| Single `end` per outcome path / at least one `end` | Graph terminates somewhere | Approval looping with no exit |
| **Reachability** | Every node reachable from `start` via edges | Orphan node (guide §4 step 3) |
| **No orphans** | No node disconnected from the flow | A cloned approval left unconnected |
| Approval roles present | Every `approval`/`expert_review` has a non-empty, known `role` | `approval{role: ""}` — nobody eligible, step deadlocks |
| Condition branches complete | Every `condition` has both outcome edges; every `expert_review` both outcomes | Amount > 500M with no "yes" edge — purchase vanishes |

(Note on "single end": plan/guide phrase validation as "single start/end". In the seeded flows there are multiple `end` nodes with different `result`s (`fulfilled`, `rejected`, `purchase_requested`). Read the rule as the guide intends: exactly one `start`, and `end` nodes must exist and be reachable terminals — no dangling non-terminal exits. Implement it so the seeded v2 graphs pass.)

Validation failures are **listed errors**, not a swallowed boolean: "node `cto-approval` unreachable from start", "condition `amount-check` missing false branch". The editor shows each; the human fixes the draft; nothing publishes until the list is empty.

A **reachable** node is one a traversal from `start` following edges can visit. An **orphan** is one no traversal reaches — dead weight that would also strand pinned StepInstances if it ran.

## 7. Assignment upgrade — explicit, confirmed, history-retained

`assign_workflow` (chat intent, plan §2) re-points one `(organization_id, category_id)` slot at a published version. `show_assignments` (read intent) lists current bindings. Both follow the Phase 4 write pattern: typed command → entity resolution → RBAC → confirmation card → execute → audit.

- **RBAC:** `platform_admin` for global library workflows; `org_admin` for the org's own workflows (plan §2 registry). A plain member attempt is refused before anything changes.
- **History retained:** the assignment row's past targets are kept (plan §1: "exactly one active per slot, history retained"). "Who ran which version when" is an audit question with a permanent answer — overwriting history is forbidden.
- **Explicit:** no publish, clone, or AI proposal ever reassigns implicitly (§3). The confirm card names org, category, old version, new version — the human approves exactly that change.

## 8. The pinning test — Phase 11's done-when, made concrete

**Pinning** (again, because it is the phase's proof): a request's `workflow_version_id` is frozen at submit (plan §1). The test:

1. Submit a request in Org1-IT (pins v2). It sits mid-flow.
2. Publish v3 (threshold raised or approver added) and `assign_workflow` Org1·IT → v3.
3. Assert: the in-flight request still executes v2 — same nodes, same threshold, same approvers; its StepInstances continue against v2 ids.
4. Assert: a *new* Org1-IT submit pins v3 and shows v3 in the Phase 9 overlay.

If either assertion fails, publish/assign is leaking into live requests — the exact governance failure §§1–3 exist to prevent (manual editing split: editor first, chat assignment second; guide §2).

## 9. Pitfalls expanded (guide §7, with the mechanism)

- **Editing a published version in place.** Even a "small" threshold tweak rewrites the rules under every pinned request and falsifies its history. Fix: clone-to-draft, always (§2).
- **Auto-reassigning on publish.** One author's Publish silently changes every tenant's approvals spend path. Fix: publish = supply, assign = effect, separate confirmed act (§§3, 7).
- **Validation only in the editor UI.** Phase 12's fake parser (and any API caller) would bypass it with invalid graphs. Fix: domain validator, one implementation (§6).
- **Overwriting assignment history.** Loses the audit chain of which org ran which version under which request cohort. Fix: append-style history, one active row (§7).
- **Treating picker/editor state as persisted.** Unsaved arrangements feel saved (they render!) — closing the tab loses them. Fix: only Publish/commands persist; the distinction is shown in the UI test.
- **Approving graphs with dead approvals.** An `approval` whose role matches no assignment in some org deadlocks requests at runtime. Fix: roles-present rule now; eligibility resolution stays runtime (Phase 6 semantics).
- **Skipping the pinning test because "it obviously works".** Pinning is the invariant most easily broken by an innocent refactor. Fix: the §8 assertions run in the phase's automated suite.

## 10. Glossary

| Term | One-line meaning |
|---|---|
| Draft / published | Editable working copy / frozen immutable version (the only two states) |
| Immutable | Published graph JSON never changes; change = publish a new version |
| Clone-to-draft | Copying a published graph into a new editable draft row |
| Publish | Promoting a valid draft to a new immutable version; changes nothing live |
| Assignment | `(org × category) → version` binding; the explicit act that makes a version run |
| Lifecycle | draft → validated → published → assigned → superseded (but retained) |
| Editor fields | The fixed editable slots per node type (`role`, `field/op/value`, …) |
| Validation | Domain rules (single start, reachability, no orphans, …) checked pre-publish |
| Reachable / orphan | Visit-able from `start` following edges / disconnected dead node |
| Propagation / assignment upgrade | (Absent by design) publish never auto-propagates; upgrade is `assign_workflow` |
| Pinning test | Proof in-flight requests stay on their version across publish + reassign |

**Next step:** the hands-on sequence — draft clone + node editor, domain validator, publish, `assign_workflow`/`show_assignments`, pinning test — is in [`phase-11-workflow-editing-manual.md`](phase-11-workflow-editing-manual.md) §3–§5.
