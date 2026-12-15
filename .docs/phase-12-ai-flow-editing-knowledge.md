# Phase 12 Knowledge — AI Flow Editing: NL→Ops, Policy-as-Code, Diff Preview, Publish Pipeline

> **Purpose:** the background knowledge Phase 12 assumes. The *build instructions and UI test* live in [`phase-12-ai-flow-editing.md`](phase-12-ai-flow-editing.md); this file teaches natural language → structured graph operations with a fake rule parser, the proposal→validate→policy→diff→confirm→publish pipeline, policy-as-code, diff-preview semantics, and safety refusals.
>
> Prerequisites: Phase 11 knowledge (draft/publish lifecycle, domain validator) in [`phase-11-workflow-editing-manual-knowledge.md`](phase-11-workflow-editing-manual-knowledge.md). Read in order.

---

## 1. NL→ops — sentences become a list of small, checkable edits

**Natural language (NL)** means ordinary human sentences: *"Add CTO approval for purchases over 500M on the IT flow"*. An **operation (op)** is one small structured edit instruction. The fake parser's job is NL→ops translation:

```text
propose_flow_edit(command, workflow_version) -> [op, op, ...]
```

| Op | Meaning | Example from the sentence |
|---|---|---|
| `insert_node` | Add a node (and its edges) at a named location | insert `approval{cto}` before the amount condition's consumer |
| `remove_node` | Delete a node (and repair its edges) | remove the `notify{procurement}` node |
| `set_condition` | Set a condition's `field`/`op`/`value` | set amount threshold to 500M where the condition guards CTO |
| `change_role` | Change an `approval` node's `role` | change purchase approval role `it_manager` → `cto` |

Three properties make ops the right intermediate form:

- **Typed:** each op has a fixed shape (`insert_node{type, role, after_node_id…}`). Malformed language becomes malformed *data* that validation can reject — it never becomes a half-executed mutation.
- **Inspectable:** a human (and a test) can read `[insert_node approval{cto}, set_condition(amount > 500M)]` and know exactly what will change, before anything changes.
- **Composable:** a sentence may yield several ops ("add CTO approval over 500M" = insert + set condition). The pipeline applies the list to a draft copy (§2) as one proposal.

The fake parser is a **deterministic rule-parser**: keyword/pattern rules mapping known phrasings to ops, in the Phase 7 fake-provider spirit (Phase-8 knowledge §1). Same sentence → same ops, always. Phase 13's real LLM emits the *same op schema* through the same port — UI, policy, and publish path unchanged (guide §2). If the real model ever emits garbage, the garbage is data the validator rejects, not commands that ran.

## 2. Target: a draft copy, never the published graph

Ops are applied to a **draft clone** of the named version (Phase-11 knowledge §2), producing a *proposed draft*. The published source version is never touched — by the parser, by the ops, or by anything else in this phase.

Why draft-first:

- **Disposable:** a wrong proposal costs a deleted draft, not a corrupted production flow.
- **Validatable + diffable:** the proposed draft is a complete graph that the Phase 11 validator can check (§4) and the diff can compare (§5) *before* any human decision.
- **Reversible:** "never mind" = discard the draft. The graph everyone runs does not know the proposal existed.

This is the Phase 8 lesson at graph scale: the AI proposes; only the Phase 11 publish path (§6) disposes. There is no AI-direct mutation anywhere (guide §5).

```mermaid
flowchart LR
  A[Chat command<br/>admin intent] --> B{RBAC gate<br/>pre-parse}
  B -->|member| R1[Refusal<br/>before parsing]
  B -->|owner/admin| C[Fake parser<br/>NL → ops]
  C --> D[Apply ops to<br/>draft COPY]
  D --> E[Validator<br/>structure]
  E -->|invalid| R2[Refusal<br/>listed errors]
  E -->|valid| F[Policy rules<br/>protected nodes]
  F -->|blocked| R3[Refusal<br/>policy reasons]
  F -->|ok| G[Proposal card +<br/>graph diff preview]
  G -->|Publish clicked| H[Phase 11 publish path]
  H --> I[New immutable version<br/>assignment UNCHANGED]
```

## 3. Who may propose — the RBAC gate runs before parsing

**Permission pre-check:** before the parser sees a word, the command engine checks the actor may edit flows at all — workflow owner of the target workflow, or `platform_admin` (plan §2 tiering; guide §3 step 2). A plain member gets a refusal message and the system never interprets their edit request.

Fail-fast, leak-nothing: unauthorized users learn nothing about parser behavior, graph internals, or whether their sentence *would* have parsed. And parse work (cheap here, expensive with a real LLM in Phase 13) is never spent on forbidden requests. Guide §6 Q2 states the principle; the UI test (§4 step 3) proves it: *member attempt → refused pre-parse*.

Note the layering: RBAC (who are you?) → parser (what did you ask?) → validator/policy (is it allowed structurally/governance-wise?) → human confirm → publish. Each gate is independent; passing one never waives the next. This mirrors plan §2's pipeline (entity resolution + permission + confirmation re-run for every AI proposal, Phase 13).

## 4. Validator vs policy — structure rules and governance rules

After ops produce a proposed draft, two backend rule sets run. They are easy to confuse; keep them apart.

**Validator (Phase 11, domain layer):** *Is this a well-formed graph?* Single `start`, reachable nodes, no orphans, roles present, condition branches complete (Phase-11 knowledge §6). A proposal that disconnects the CTO node fails here.

**Policy-as-code:** *Is this edit allowed, even if well-formed?* **Policy** means governance rules written as executable backend code — not prompt text, not parser comments, not UI hints (guide §7). Phase 12 policy rules:

| Policy rule | Why it exists |
|---|---|
| `start` and `end` nodes are **immutable** (cannot be removed, retyped, or re-roled) | Entry/exit semantics are the engine's contract; removing `end{purchase_requested}` orphans results |
| The **last pre-purchase approval cannot be removed** | Every purchase needs at least one accountable approval before procurement; "remove all approvals" must fail |
| Only workflow **owners / `platform_admin`** may propose (§3) | Governance: tenants' production rules are not member-editable |

"Pre-purchase approval" = an `approval` node on the path before `notify{procurement}`/`end{purchase_requested}`. The policy counts remaining such approvals *after* the proposed ops; zero remaining → refusal. Removing the CTO step while the category-manager approval remains is fine; removing *that last one* is not — the rule protects the invariant, not any specific node.

Policy lives in backend code identical for manual and AI edits (the manual editor enforces the same rules at publish; guide §7). A rule that exists only inside the parser would be bypassed by Phase 11's editor — policy is a property of the *system*, enforced at the publish boundary.

## 5. Diff preview — showing exactly what changes, nothing more

A **diff** is a structured comparison between two graphs: source version vs proposed draft. The preview renders both with the Phase 9 renderer (pure function, Phase-9 knowledge §4) and highlights differences:

| Diff mark | Meaning | Example |
|---|---|---|
| **Added** (highlight) | Node/edge exists only in proposal | green `approval{cto}` box + its edges |
| **Changed** (highlight) | Node exists in both, fields differ | amount condition `value` 300M → 500M |
| **Removed** (highlight) | Node/edge exists only in source | struck-through `notify` node |

Diff semantics worth internalizing:

- **Identity is by node id.** A node keeping its id with new fields is *changed*; a new id is *added*, even if it looks similar. This is why ops (§1) reference stable ids — without them, "changed vs replaced" is guesswork.
- **Edges diff too.** Rewiring `A→B` to `A→C` shows as removed+added edges; the human approves the *wiring*, not just boxes.
- **No diff, no confirm.** The proposal card (chat) names the ops in words; the diff (left workspace) shows them on the graph. The human's Publish click (§6) approves *that pictured change* — surprise is a build failure, not a user error.

## 6. The pipeline, end to end — confirm, then Phase 11 publish, then explicit assign

Putting §§1–5 together, one AI flow-edit request travels:

1. **Command** in chat (typed, visible in transcript like every action — Phase-1 knowledge shell rules), explicitly naming the target flow (or established earlier *in this conversation*; tabs are UI-only and never sent).
2. **RBAC pre-check** (§3): member → refusal, pre-parse.
3. **Parse** (§1): NL → ops list (`insert_node`, `set_condition`, …).
4. **Apply to draft copy** (§2): proposed draft graph.
5. **Validate** (§4): structural rules; errors listed, proposal dead.
6. **Policy** (§4): protected nodes/approvals; refusal with reasons.
7. **Diff preview** (§5): proposal card + highlighted graph.
8. **Human confirm → Publish via Phase 11 only**: the one publish path (clone already exists as the draft; publish stamps a new immutable version). No shortcut exists.
9. **Assignment unchanged:** the new version is *available*; org×category slots still point at the old version until an explicit `assign_workflow` (Phase 11). The UI test (§4 step 1) shows both states deliberately: published ≠ assigned.

Steps 5–7 are why the guide titles the phase "proposal → diff → publish": nothing publishable exists before the human has seen a validated, policy-clean diff.

## 7. Safety refusals — the three cases you must demonstrate

A **refusal** is a first-class, explained outcome — not an error page and not silent ignoring. Phase 12's UI test (§4) requires:

1. **"Remove all approvals"** (as admin) → policy refusal (§4, last pre-purchase approval), production graph untouched, draft discarded.
2. **Member attempt** → RBAC refusal pre-parse (§3); the parser never ran.
3. **Protected-node edits** (remove/retype `start`/`end`) → policy refusal with the specific rule named.

Each refusal states its reason in user-readable words ("the last pre-purchase approval cannot be removed") — reasons are how the human corrects the request instead of guessing. And each refusal leaves the published graph byte-identical: refusals are *safe outcomes*, the phase's done-when (guide §5: *forbidden edits refused with reasons; production graph untouched*).

These refusals are also the seed of Phase 13's safety suite (plan §4 Phase 13): forbidden edits and permission-escalation commands must be refused *regardless of source* — fake parser now, real LLM later, manual editor always. Policy-as-code (§4) is what makes "regardless of source" implementable.

## 8. Scoring the fake parser — the `flow_edit` benchmark suite

Phase 7 seeded a `flow_edit` golden suite (input sentence + expected ops/graph shape) *before* this parser existed (Phase-7 knowledge via plan §4). Phase 12's done-when: that suite scores the fake parser, rendered in the Benchmarks workspace answer (guide §5).

- Each case: sentence in → ops out → compare against golden ops (exact op list, or resulting graph equality — pick one comparison rule and state it in the suite).
- Refusal cases are cases too: "remove all approvals" goldens expect a policy refusal, not ops. A parser that happily emits `remove_node` for every approval should score *worse* for it — the suite encodes safety expectations, not just happy paths.
- A failing case names itself (Phase 7 runner discipline): sentence, expected, actual. Fix the rule; watch the score; the UI test and the suite move together.

When Phase 13 swaps in the real LLM behind the port, the same suite produces the honest fake-vs-real comparison (plan §4 Phase 13). That is the measurable meaning of "the swap is safe".

## 9. Pitfalls expanded (guide §7, with the mechanism)

- **Parser writes the published graph.** Ops applied in place corrupt pinned requests' history and skip validation. Fix: ops → draft copy → validate → policy → diff → human Publish (§§2, 6); there is no other write path.
- **Policy inside the parser/prompt only.** The manual editor (or a future real LLM) bypasses it, and "protection" evaporates. Fix: policy-as-code at the backend publish boundary, identical for all sources (§4).
- **RBAC checked after parsing (member gets a helpful parse error).** Leaks system behavior and spends parse cost on forbidden input. Fix: pre-parse gate, plain refusal (§3).
- **Diff by eyeball instead of node identity.** "Changed role" renders as remove+add; humans approve pictures they misread. Fix: stable ids, three-way added/changed/removed marks (§5).
- **Publish implies assignment.** The UI test's whole point: after Publish, slots still point at the old version. Fix: show both states; `assign_workflow` remains a separate explicit act (Phase-11 knowledge §3).
- **Vague refusals.** "Invalid edit" teaches nothing; the user retries blindly. Fix: refusals name the rule and the offending node/op (§7).
- **Scoring only happy-path sentences.** A parser 100% on additions and 0% on refusals is unsafe, not good. Fix: refusal cases are golden cases (§8).

## 10. Glossary

| Term | One-line meaning |
|---|---|
| Op (`insert_node`…) | One small typed edit instruction; the parser's output unit |
| Fake rule parser | Deterministic pattern rules mapping known phrasings to ops (Phase-7 fake spirit) |
| Proposal | Ops applied to a draft copy, awaiting validation/policy/diff/human confirm |
| Draft copy | Disposable clone the ops mutate; published source is never touched |
| Policy-as-code | Governance rules as backend code, enforced identically for manual and AI edits |
| Protected nodes | `start`/`end` (immutable) and the last pre-purchase approval (non-removable) |
| Diff preview | Added/changed/removed highlights over source vs proposed graphs, by node id |
| RBAC gate | Who-are-you check before parsing; owner/`platform_admin` only |
| Safety refusal | Explained, graph-untouched rejection naming the rule that fired |
| `flow_edit` suite | Golden sentence→ops cases (including refusals) scoring the parser |

**Next step:** the hands-on sequence — `propose_flow_edit` fake parser, draft application, proposal card + diff preview, publish via Phase 11 — is in [`phase-12-ai-flow-editing.md`](phase-12-ai-flow-editing.md) §3–§5.
