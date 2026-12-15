# Phase 2 — Multi-Org Foundation: Organizations, Units, Persons, Assignments, ORM + Chart UI

> **Goal in one sentence:** Real tenancy exists — two seeded organizations, global persons with many assignments, per-org categories/warehouses/workflows — and the organization chart renders in the left workspace under an active-organization context.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 2. Requires Phase 1 done.
>
> **Knowledge companion:** background concepts for this phase — relational modeling and keys, multi-tenancy scoping, SQLAlchemy/Alembic, `parent_id` trees, seeding & JSONB graphs, the "Act as" switcher, chart rendering, tenancy testing — are taught in [`phase-02-multi-org-foundation-knowledge.md`](phase-02-multi-org-foundation-knowledge.md). Read it before building the schema.

---

## 1. Concepts you are learning in this phase

### 1.1 Tenancy scoping

Every tenant record (units, warehouses, items, requests, stock) carries `organization_id`, and every query runs inside an **active organization**. Cross-org id lookups must return 404 — isolation is proven by test, not by trust.

### 1.2 Assignment is an entity, not a join table

A `Person` is global (one human). An **Assignment** `(person, organization, unit, roles, title, is_primary)` is their seat. Sara can be IT expert in Org1, Support warehouse manager in Org1, and member of Org2 — one person record, three assignments, chart shows her under every unit. A single `department`/`role` field on the user cannot express this.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| `organization_id` on tenant tables | One deployment hosts many orgs safely | Queries that forget org scope (cross-org leaks) |
| WorkflowAssignment `(org × category) → workflow_version` | Same library flow, different versions per org | Publishing silently changing an org's flow |
| Tree rendering from `parent_id` | OrgUnit is a tree (IT → Infrastructure → Networks) | Hard-coded unit lists/depths |

---

## 2. Where this phase sits

- **Depends on:** Phase 1 (running skeleton, shell, switcher placeholders).
- **Unlocks:** Phase 3 command engine (entities to resolve), Phase 5 requests, Phase 6 engine (eligibility from assignments).
- **Out of scope:** chat routing (Phase 3 re-routes chart entry through chat and removes the direct component path), real auth (Phase 15 “Act as” switcher stays).

Planned modules (plan §3): `backend/app/organizations/` (organizations, units, persons, assignments, categories), minimal `workflow/` tables, `catalog/` skeleton (warehouses, items, stock quantities).

---

## 3. What you will build

1. **Schema + Alembic initial migration:** organizations, units (`parent_id`, `manager_person_id`), persons, assignments, categories, warehouses, items, stock; workflow library tables (`workflows`, `workflow_versions`, `workflow_assignments`).
2. **Seed two organizations:** “Nikan Industrial Group” and “Pars Support Co”, each with unit trees (IT/Support/Operations…), per-org categories (Org2 adds custom “Facilities”), warehouses per unit.
3. **Seed global persons:** including Sara in 3 places (Org1 IT expert, Org1 Support warehouse_manager, Org2 IT expert) and a `platform_admin` person.
4. **Seed library workflows:** IT/Support/General graph JSON v1 + assignments binding each org×category to a version — Org2 IT deliberately on an older/different version to prove per-org divergence.
5. **“Act as person” switcher:** sets current person + active org; only orgs where the person holds assignments are selectable.
6. **Organization Chart component** in the left workspace: unit tree with manager edges, persons under every unit of their assignments, role badges.

---

## 4. UI test (exact script)

1. Switch active org → chart, warehouses, and categories all change context.
2. In Org1, find Sara under IT *and* under Support; in Org2, find her again under IT.
3. As a person with no Org2 assignment, open the switcher → Org2 is absent/disabled.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Automated test asserts every tenant query path filters by org (cross-org id lookup → 404).
- [ ] Sara's three assignments all render; Org2 IT uses a different workflow version than Org1 IT.
- [ ] Switcher only offers orgs where the current person holds an assignment.
- [ ] Close the phase: tick Phase 2 in `README.md`, learning-log paragraph, commit naming Phase 2.

## 6. Comprehension check

<details>
<summary>1. Why is Assignment its own entity instead of a join table or user fields?</summary>

It carries data (roles, title, primary flag) and a person needs many seats simultaneously. Chart and approvals resolve *which seat* a person acts from.
</details>

<details>
<summary>2. Why must Org2 IT seed a different workflow version?</summary>

To prove divergence early: same category, different org, different pinned version — the property Phases 5, 6, and 11 rely on.
</details>

## 7. Common pitfalls

- **Filtering org in the frontend only:** scoping must be server-side; the UI switcher is convenience, not security.
- **Duplicating Sara per org:** one global Person, many Assignments — duplicate person records break linking later (Phase 4).
- **Keeping the direct chart fetch:** Phase 3 removes this direct path; don't build more direct component data paths on top of it.

## 8. Next phase preview — Phase 3

Deterministic command engine v1: read commands, entity resolution, RBAC read gate, telemetry — and the chart reached through chat. See [`phase-03-command-engine-read.md`](phase-03-command-engine-read.md).
