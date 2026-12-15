# Phase 9 — Flow Graph Visualization + Assignment Overlay

> **Goal in one sentence:** Any workflow version renders as an interactive graph — with its org×category assignment chips and, on a request, the live step states overlaid on the pinned graph.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 9. Requires Phases 2 and 6 done.
>
> **Knowledge companion:** background concepts for this phase — React Flow nodes/edges/handles/viewport, graph-as-pure-render-function of (version, instances), layered layout direction, assignment chips overlay, pinned-version request step-state overlay, version picker as local view state, zoom/pan basics — are taught in [`phase-09-flow-visualization-knowledge.md`](phase-09-flow-visualization-knowledge.md). Read it before building the canvas.

---

## 1. Concepts you are learning in this phase

### 1.1 Graph-as-data rendering

A `WorkflowVersion` is data (`nodes[]` + `edges[]` JSONB, six node types). Rendering is a **pure function** of `(version, step instances)`: same inputs → same picture, in component tests and in the browser. No graph state lives in the frontend beyond unsaved editor arrangements (later, Phase 11).

### 1.2 Assignment overlay

Chips on the graph answer “who uses this version?” — e.g. “Org1·IT active since…, Org2·IT on v2”. Switching active org re-scopes which assignments are shown. This makes the Phase 2 per-org divergence visible at a glance.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Pure render function | Fixture-tested components; deterministic screenshots/stories | Canvas state diverging from stored graph |
| Version picker over library | Users inspect drafts/published versions safely | Rendering “current workflow” without a version |
| Request overlay on pinned version | Shows the truth of an in-flight request | Overlaying on whatever version is assigned now |

---

## 2. Where this phase sits

- **Depends on:** Phase 2 (library versions + assignments), Phase 6 (StepInstances to overlay).
- **Unlocks:** Phase 11 manual editor (live preview reuses this renderer), Phase 12 diff preview (highlights reuse overlay logic).
- **Out of scope:** editing/publishing (Phase 11), diffs (Phase 12), branches execution semantics were Phase 10's engine work.

Access path: `show_flow` command (registered in Phase 3 as a launcher placeholder's real answer now).

---

## 3. What you will build

1. **React Flow canvas** rendering any `workflow_version` (nodes with type/role labels, edges).
2. **Flow workspace answer:** library list → version picker → graph, opened via the `show_flow` chat command.
3. **Assignment chips** on the graph (org·category, active-since, version), re-scoped by active org.
4. **Request overlay:** detail view shows step states on the pinned version's graph (current node highlighted, history in tooltips).

---

## 4. UI test (exact script)

1. Open Org1's IT workflow → graph + its assignment chips render.
2. Open an in-flight request → current node highlighted, history tooltips on completed steps.
3. Switch active org → shown assignments re-scope to that org.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Component test on a fixture graph passes.
- [ ] Overlay always uses the request's pinned version, never the currently assigned one.
- [ ] Reached only via `show_flow` command (no direct graph fetch from components).
- [ ] Close the phase: tick Phase 9 in `README.md`, learning-log paragraph, commit naming Phase 9.

## 6. Comprehension check

<details>
<summary>1. Why must rendering be a pure function of version + instances?</summary>

So the same graph renders identically in tests, stories, and production — and Phase 11/12 preview/diff reuse exactly this function instead of inventing new renderers.
</details>

<details>
<summary>2. Why overlay on the pinned version for requests?</summary>

The pinned version is what actually executed. Overlaying the currently-assigned version would misrepresent history.
</details>

## 7. Common pitfalls

- **Fetching graph data directly in the component:** all reads go through chat commands (UI invariant, audited since Phase 3).
- **Mutating graph JSON for layout:** layout is view state; stored graph data stays untouched.
- **Chips from all orgs always:** assignments shown are scoped by active org context.

## 8. Next phase preview — Phase 10

Branches, conditions, and stock checks: seeded workflows v2 with per-org variants. See [`phase-10-branches-conditions-stock.md`](phase-10-branches-conditions-stock.md).
