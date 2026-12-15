# Phase 9 Knowledge — Flow Visualization: React Flow Canvas, Overlays, Version Picker

> **Purpose:** the background knowledge Phase 9 assumes. The *build instructions and UI test* live in [`phase-09-flow-visualization.md`](phase-09-flow-visualization.md); this file teaches the concepts behind them — React Flow nodes/edges/handles, graph-as-pure-render-function, layered layout, assignment chips, request step-state overlay, and the version picker as local view state.
>
> Prerequisites: Phase 8 knowledge (AI drafting behind the provider port) in [`phase-08-ai-request-drafting-knowledge.md`](phase-08-ai-request-drafting-knowledge.md). Read in order.

---

## 1. A workflow version is data — the graph behind the picture

A `WorkflowVersion` stores its graph as JSONB data: `nodes[]` plus `edges[]` (Phase-2 knowledge §1.2, plan §1). Nothing about the picture is stored — no coordinates, no colors, no arrow curves. The picture is *derived* every time it is shown.

- A **node** is one step-box in the graph: one entry in `nodes[]`, e.g. `{id, type: "approval", role: "cto"}`.
- An **edge** is one directed arrow: one entry in `edges[]`, e.g. `{from: "stock-check", to: "cto-approval"}`.
- **Directed** means the arrow has a head: flow goes left-to-right (metaphorically) along it, never backwards unless an edge says so.

Only six node types exist (plan §1): `start`, `approval{role}`, `expert_review{role, outcome}`, `condition{field,op,value}`, `notify{role,message}`, `end{result}`. The renderer maps each type to a box style and label: `approval{cto}` → "Approval · CTO".

```text
nodes: [{id:"s", type:"start"}, {id:"a1", type:"approval", role:"direct_manager"},
        {id:"c1", type:"condition", field:"amount", op:">", value:500000000},
        {id:"e", type:"end", result:"purchase_requested"}]
edges: [{from:"s", to:"a1"}, {from:"a1", to:"c1"},
        {from:"c1", to:"e"}, ...]
```

That JSON is the whole truth. The canvas is a *view*; if you ever find yourself "fixing" the canvas to fix the graph, you have the layers backwards (guide §7: mutating graph JSON for layout is forbidden).

## 2. React Flow vocabulary — nodes, edges, handles, viewport

**React Flow** is a frontend library for rendering interactive node-graph canvases. You need five of its concepts; everything else is decoration.

| Concept | Meaning | PurchaseFlow use |
|---|---|---|
| Node | A rendered box with a position | One `FlowNode` → one box showing type + role |
| Edge | A rendered arrow between two boxes | One graph edge → one arrow, labeled if conditional |
| Handle | The small dot on a box where an edge attaches | Input handle (top/left), output handle (bottom/right) — by direction |
| Viewport | The camera: center, zoom level, pan offset | Lets users explore big graphs without scrolling a page |
| Fit view | Auto-zoom/pan so the whole graph is visible | The default on open — user sees the whole flow at once |

**Pan** = dragging the background to move the camera. **Zoom** = mouse-wheel/pinch scaling. Both change only the viewport — never the stored graph. Positions on screen during viewing are *layout output* (§3), not data.

One subtlety: React Flow nodes are *mounted components* (live React elements). Moving a box on screen edits React Flow state, not the JSONB graph — which is exactly why viewing is safe and editing (Phase 11) is a separate, explicit act.

## 3. Layout — computing positions from a directed graph

**Layout** means assigning `(x, y)` screen positions to nodes so the picture is readable. Phase 9 uses a **layered layout**: nodes are placed in vertical layers left-to-right (or top-to-bottom) by their distance from `start`.

- **Layer assignment:** longest-path depth from `start`: `start`=layer 0, its successors layer 1, and so on. (Longest, not shortest, so converging branches line up.)
- **Direction:** pick one and keep it. Left-to-right suits wide screens and matches the chat-first two-column shell (Phase-1 knowledge §3): graph in the left workspace, reading like a pipeline.
- **Within a layer:** order siblings consistently (e.g. by node id, or by edge order) so the same graph always lays out identically — deterministic pictures, stable screenshots in tests.

Layout is a **pure function** of the graph (§4): feed it the same `nodes+edges`, get the same positions. That property is what makes the component fixture-testable (guide §5: component test on a fixture graph).

```mermaid
flowchart LR
  S[start] --> A[approval<br/>direct_manager] --> T[expert_review<br/>expert] --> C{condition<br/>category} 
  C -->|IT| I[approval<br/>it_manager] --> K{condition<br/>amount}
  C -->|Support| P[approval<br/>unit_manager] --> K
  K -->|over| Q[approval<br/>cto] --> E[end]
  K -->|under| E
```

Layers here: `start`=0, `direct_manager`=1, `expert_review`=2, category condition=3, branch approvals=4, amount condition=5, `cto`=6, `end`=7 (or 6 on the under-branch — longest-path puts `end` last, which is fine).

## 4. Graph-as-pure-render-function: `(version, instances) → picture`

**Pure function** means: output depends only on the inputs — no hidden state, no clock, no "whatever the server said last". Phase 9's renderer is:

```text
render(workflow_version, step_instances) -> canvas
```

- **Inputs:** the version's `nodes+edges` (what the steps *are*) and, for a request, the `StepInstance` rows (what *happened* to each node: status `pending|approved|rejected|completed|skipped`, plan §1).
- **Output:** boxes with labels, arrows, and status styling (e.g. completed = filled, current = highlighted, skipped = dimmed).
- **No extra inputs:** not the currently-assigned version, not the active org's latest publish, not layout tweaks saved somewhere. Same inputs → same picture, in tests, stories, and production.

This purity is the unlock for later phases: Phase 11's live preview is `render(edited_draft, [])`; Phase 12's diff is `render(base) vs render(proposed)` with highlights. One renderer, three uses (guide §1.1, §6 Q1).

## 5. Assignment chips — the overlay that answers "who uses this?"

An **overlay** is extra information drawn *on top of* the base picture without changing the base data. **Assignment chips** are small labels answering: which `(organization × category)` slots currently point at this `WorkflowVersion`?

Example chip: `Org1 · IT — active since 2026-11-01` on the version Org1-IT currently runs.

- A chip is data from `WorkflowAssignment` rows (Phase-2 knowledge §1.2): `(organization_id, category_id) → workflow_version_id`, exactly one active per slot, history retained.
- **Scoping:** chips shown follow the active organization context (Phase-2 knowledge §2). In Org1 context you see Org1's assignments to this version; switching org re-scopes the chips (guide §4 step 3). Showing every org's chips always would leak other tenants' configuration into your view.
- Chips make the Phase 2 deliberate divergence visible at a glance: Org1-IT on v3, Org2-IT still on v2 — same library, different pinned choices.

Chips are read-only decoration. They never reassign anything — reassignment is the explicit `assign_workflow` command of Phase 11.

## 6. Request overlay — step states on the pinned version

For an in-flight **PurchaseRequest**, the detail view renders the *pinned* version's graph (the version captured at submit, plan §1) and overlays each node's `StepInstance` status:

| Step status | Canvas meaning |
|---|---|
| `completed` / `approved` | Done — history tooltip shows actor, decision, comment |
| `pending` (current) | Highlighted — this is where the request sits now |
| `pending` (future) | Plain box — not yet reached |
| `skipped` | Dimmed/struck — branch evaluated, not taken (Phase 10) |
| `rejected` | Marked — path leads to `end{rejected}` |

**Pinned** means frozen at submit: even if the org is later reassigned to v3 (Phase 11), this request keeps executing v2, and the overlay must show v2. Overlaying the currently-assigned version would *lie about history* (guide §6 Q2). The stepper on the request detail (Phase 6) is the linear version of this same overlay.

History **tooltips** (hover popups: who approved, when, with what comment) are pure presentation of StepInstance fields (decision/comment/actor/outcome JSON, plan §1) — reading them changes nothing.

## 7. The version picker — local view state, the sanctioned exception

The Flow workspace needs a **version picker**: library list → choose a workflow → choose a version → see its graph. The picker is **local editor/view state** in frontend terms: which version am *I looking at* right now.

Local state means React state in the tab (remembered across renders, never sent as authority). It falls under the plan §0/§5 exception: *unsaved local editor state* may exist without a chat command — the moment an action persists, it must emit a command. Picking a version persists nothing; it is inspection.

This is also why the picker lists *drafts and published* versions safely: viewing a draft mutates nothing. Drafts become dangerous only at publish — a Phase 11 act through the command pipeline.

Access path stays the invariant: the graph opens via the `show_flow` chat command (guide §2, §5) — nav click emits the typed command, the answer arrives addressed to a workspace tab (Phase-1 knowledge §3 shell rules). The picker itself issues no direct fetches; it re-renders from data the chat pipeline already delivered.

## 8. Zoom, pan, and performance basics

- **Zoom/pan are viewport-only.** They scale/translate the camera; node data is untouched. Users can explore a 20-node v2 graph (Phase 10) comfortably at any zoom.
- **Fit view on open** prevents the classic "blank canvas" bug report: graph rendered off-screen at 100% zoom, looking empty.
- **Performance scale:** demo graphs are tens of nodes. React Flow handles hundreds before you need virtualization (only rendering on-screen nodes) — note the term, don't build it. The real perf rule here is simpler: layout must be computed once per `(version, instances)` change, not on every mouse-move. Purity (§4) gives you that for free — memoize on the inputs.
- **Labels over decoration:** role and outcome text (`approval · cto`, `expert_review · in_stock`) carry the meaning. Colors assist; they never encode the only copy of a fact.
- **Minimum zoom floor:** clamp zoom (e.g. 0.25×–2×) so users cannot lose a graph at microscopic scale or overflow their screen at huge scale; "fit view" (§2) is always one click away.
- **Selection is view state too:** clicking a node to highlight it (or open its tooltip) changes only local UI state — like the version picker (§7) — never the stored graph.
- **Keyboard basics worth having:** arrow-key/board navigation and a visible focus ring help non-mouse users; keep them cheap and do not let them mutate data.

## 9. Pitfalls expanded (guide §7, with the mechanism)

- **Direct graph fetch in the component.** Bypasses the chat pipeline, so the audit trail (transcript) misses the read and Phase 3's frontend audit fails. Fix: `show_flow` command delivers the graph; component renders it.
- **Mutating graph JSON for layout.** Writing coordinates back into `nodes` pollutes immutable published versions with view preferences — and breaks pinning equality. Fix: layout is computed view state (§3); stored JSON untouched.
- **Overlaying the assigned version on a request.** Shows steps the request never took. Fix: overlay always uses `request.workflow_version_id` (pinned), never the current assignment.
- **Chips from all orgs.** Cross-tenant configuration leak, violating active-org scoping (Phase-2 knowledge §2). Fix: chips filtered by active org.
- **Version picker as persistence.** Treating "selected in picker" as "assigned" silently changes production rules. Fix: picker is local view state (§7); assignment is Phase 11's explicit command.
- **Non-deterministic layout.** Random sibling order → flickering pictures and flaky component tests. Fix: stable ordering rule (§3).

## 10. Glossary

| Term | One-line meaning |
|---|---|
| Node / edge | One step-box / one directed arrow in the version graph JSON |
| Handle | Attachment dot on a node box where edges connect |
| Viewport | Camera state (center + zoom + pan); viewing only, never stored |
| Layout | Computing node positions, here layered by longest-path distance from `start` |
| Pure render function | `render(version, instances)` — same inputs always give the same picture |
| Overlay | Extra drawings (chips, statuses) on the base graph without changing its data |
| Assignment chip | Label: this org×category currently runs this version (active-org scoped) |
| Pinned version | The version frozen on the request at submit; overlays use it, not the current assignment |
| StepInstance status | `pending|approved|rejected|completed|skipped` per node per request |
| Version picker | Local view state choosing which version to inspect; persists nothing |

**Next step:** the hands-on sequence — React Flow canvas, Flow workspace answer, chips, request overlay — is in [`phase-09-flow-visualization.md`](phase-09-flow-visualization.md) §3–§5.
