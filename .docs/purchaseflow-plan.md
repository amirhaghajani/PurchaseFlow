# PurchaseFlow — Step-by-Step Implementation Plan (multi-org, command-engine-first)

## 0. Decisions fixed (from planning interview)

- **Name: PurchaseFlow** — *Purchase* (buy-request domain) + *Flow* (versioned approval graph). Tagline: *"Purchase requests that flow through a living graph — reshaped by conversation."*
- **Multi-organization system:** one deployment hosts many organizations; every tenant record is scoped by `organization_id`. **Multi-workflow:** a workflow library of versioned graphs exists; **WorkflowAssignment** binds (organization × category) → exactly one active `workflow_version`. The same workflow/version can be assigned to many organizations; different orgs use different versions for the same category. Publishing a new version never silently reassigns orgs — an assignment upgrade is an explicit act.
- **Global Person model:** one `Person` (human) + one login account, holding many **Assignments** `(person, organization, unit, roles[], title, is_primary)`. One person can sit in several units and several organizations at once (e.g. Sara = IT expert in Org A *and* Support warehouse manager in Org A *and* member in Org B). Permissions derive only from assignments in the **active organization** (UI/chat context switchable via `switch to <org>` for members of several orgs).
- **Tiered RBAC:** `platform_admin` (global flag on the person/account) > `org_admin` (assignment role) > unit-level roles (`unit_manager`, `warehouse_manager`, `expert`, `it_manager`, `cto`, `requester`) — permissions declared per command/step and enforced server-side.
- **Chat-first, LLM-last command routing:** UI buttons and a **deterministic bilingual (EN+FA) rule engine** resolve known commands with zero LLM calls; only unmatched text falls back to the LLM, which may *propose* the same structured command through the same permission/confirmation pipeline. Every executed command is visible in the chat transcript with its routing source (`rule · no LLM` vs `AI proposal`), so LLM usage saved is measurable and benchmarked.
- **README is Phase 0** — structure: title/tagline, 5-line what-is, seeded flow diagram, multi-org + workflow-assignment model, command-engine routing model (rule → LLM fallback), AI flow-editing safety model, architecture evolution, phase status table, quickstart, measured benchmark table.
- **Learning constraints:** user writes all code with AI assistance (explain → implement → UI-test → review). Modular monolith first, DDD bounded contexts as modules + clean-architecture layers; Kafka/microservices/Kubernetes/Grafana/k6 as later-phase learning deliverables. **Sizing rule (user constraint): no phase larger than one focused ≤8-hour session; split at the named checkpoint instead of widening scope.** **Runnable rule:** Phase 1 runs in the browser; every phase ends with an exact UI click-path. **AI rule:** fake-LLM provider port from Phase 1, benchmark harness from Phase 7, real LLM Phase 13.
- **Two-column chat-first UI rule (global, all phases):** layout is fixed — **right column = text chat** (transcript + command input, always visible), **left column = answer workspace** (charts, graphs, tables, cards, steppers). There is **no page navigation**: every nav link, button, and form submit anywhere in the UI emits a **visible typed command** into the right-side chat and executes only through `ChatRouter`; answers render on the left. Example: "what items did I approve this week?" (typed, or launched by a nav item/button) appears as a command in the right chat, and the approval chart renders on the left. The frontend's only execution endpoint is the chat endpoint — no component calls domain REST endpoints directly (backend automated tests may). Sole exception: *unsaved local editor state* (e.g. arranging draft graph nodes) — the moment an action persists (save/publish/approve/issue/submit), it must emit a command. The transcript is therefore a complete audit of everything the user did. **Tabs = conversations (UI-only amendment, supersedes active-tab targeting):** each tab is one conversation with its own transcript (right) and answers (left); exactly one tab is visible/active at a time and switching/closing tabs is local UI state with no backend call and no chat command. The backend never sees tabs — every chat message carries only its `conversation_id` (plus global active-org/person context). Implicit references ("approve it", "who manages this unit?") resolve against **that conversation's own history** first (entities named earlier in the same conversation), then long-term-memory defaults (below), then global context; still missing/ambiguous → deterministic clarification with options, never a guess. Answers render in the same conversation (frontend routes by `conversation_id`). Opening the same conversation in two tabs simultaneously (with sync) and a conversation-history/switcher list are **deferred** (stretch backlog, §4) — until then, one conversation per tab. **Long-term memory (cross-conversation, built Phase 13):** a persistent per-person (org-scoped where relevant) fact/preference store, independent of any conversation transcript; read as default-only context (never overrides explicit text or DB facts, permission-checked), written/deleted only via confirmed `remember_*`/`forget_*` commands, auditable. Backend re-derives entity/org from the database and re-checks RBAC for every resolution (never trusts client-sent ids).

## 1. Domain glossary (exact meanings)

- **Person** — the human (name, email). Global, not owned by an org.
- **Account** — login identity linked 1:1 to a Person (`platform_admin` flag lives here). Arrives Phase 15; before that the "Act as" switcher impersonates a Person.
- **Organization** — tenant/company. Owns units, categories, warehouses, items, requests, stock.
- **OrgUnit** — node in the org's tree (`parent_id`, e.g. IT → Infrastructure → Networks). `manager_person_id` nullable pointer = chart manager + `direct_manager` resolution source.
- **Assignment** — person's seat: `(person_id, organization_id, unit_id, roles[], title, is_primary)`. A person has ≥0 assignments; per org at most one `is_primary`.
- **Category** — per-organization request type (seeded IT/Support/General; orgs may add their own, e.g. Facilities). Workflow assignment and triage both key on category.
- **Warehouse** — belongs to one organization + one unit; `manager_person_id`; stock lives here.
- **Item / Stock** — per-org catalog entry; quantity per (warehouse, item). Quantity-only in v1.
- **PurchaseRequest** — requester person, organization (active org at submit), unit (requester's primary assignment unit), requested category, lines (item, qty), reason, urgency, status, `workflow_version_id` **pinned at submit**, `workflow_assignment_id` snapshot.
- **Workflow (library)** — reusable definition: `scope` = global template (platform-owned) or owned by one org. **WorkflowVersion** = immutable graph (`nodes[]`+`edges[]` JSONB), status draft/published. **WorkflowAssignment** `(organization_id, category_id) → workflow_version_id`, exactly one active per slot, history retained.
- **FlowNode types (only six):** `start`, `approval{role}`, `expert_review{role, outcome∈{in_stock}}`, `condition{field,op,value}`, `notify{role,message}`, `end{result}`.
- **StepInstance** — node execution per request: assigned role, eligible persons (resolved from assignments in request org at activation), status `pending|approved|rejected|completed|skipped`, decision/comment/actor/outcome JSON. Actor must ≠ requester (segregation of duties).
- **Seeded library workflows (seed data, Phase 2/10):** `IT Purchase Flow` and `Support Purchase Flow` + `General Purchase Flow`, each: submit → direct_manager approval → expert triage (confirms category on request; mismatch re-points assignment? — no: triage only *confirms or rejects with comment* in v1, category is fixed at submit to keep assignment resolution deterministic) → category condition (IT/Support branches) → expert stock-check `expert_review` → in-stock: warehouse-manager issue → `end fulfilled`; not-in-stock: category-scoped manager approval — IT branch `it_manager`, Support branch the Support unit's manager (`unit_manager` of the Support unit; never the IT manager for a Support purchase) → condition(amount > threshold-in-graph) → `cto` approval if true → notify procurement → `end purchase_requested` (receive/issue completion Phase 14). Rejection anywhere → `end rejected` with required comment.

## 2. Deterministic command engine (design fixed before phases)

**Routing pipeline for every chat message** (backend `ChatRouter` use-case, in `command_engine` module):
1. **UI command emitters** — *every* nav link (Organization Chart, Requests, Inbox, Flow, Stock, Benchmarks, admin lists), every button in the left workspace (Approve, Issue, Publish, …), and every form submit posts a typed command `{intent, slots}` to the chat endpoint; it appears in the right-side transcript exactly as the text the user would type, then routes through steps 2–4 like typed text. No UI control may call a domain endpoint directly. **Every chat request carries its `conversation_id`** (one conversation per tab; tabs themselves are UI-only and never sent — §0 amendment).
2. **Rule matching** — normalize text (lowercase; strip punctuation; collapse whitespace; EN/FA: Arabic ي/ك → ی/ک, remove ZWNJ variants, unify ة/ه*) → try intent registry patterns (verb+object templates with slot capture) in declared order → entity resolution with fixed precedence: **(1)** explicit entity named in the text, **(2)** this conversation's history (entities/slots established earlier in the same `conversation_id` thread — re-derived and RBAC-checked server-side, never trusted as-is), **(3)** long-term-memory defaults (Phase 13; permission-checked, default-only), **(4)** global active organization/person → slot validation. Ambiguous or unresolvable targets → deterministic clarification with option buttons, no LLM
3. **Permission check** — registry declares required permission; engine checks tiered RBAC from assignments in active org (platform_admin bypass). Denial returns a clear refusal (also for LLM proposals — same gate).
4. **Execution** — read intents execute directly and return a structured response (chart/table/card) rendered in the **same conversation** it was asked in (frontend routes by `conversation_id`; the backend does not know tabs). Write intents return a **confirmation card** (typed slots rendered for review) — nothing persists until Confirm; Confirm executes the application use-case (same use-cases the REST/UI endpoints call) and the success answer renders in that conversation.
5. **LLM fallback (Phase 13)** — only if no rule matched: provider proposes `{intent, slots}` in the same schema → steps 2–4 re-run (entity resolution + permission + confirmation). Provider can never execute directly.
6. **Telemetry** — every routing emits `CommandRouted{source: button|rule|llm, intent, latency_ms, llm_used, conversation_id}` → powers the `command_routing` benchmark (rule-hit rate, misroute rate, LLM-fallback rate, median latency) and the Benchmarks workspace panel (opened via its nav command).

**Intent registry v1 (extensible per phase — each new capability registers intents, never bypasses the pipeline):**

| Intent | Example (EN / FA) | Permission | Write? |
|---|---|---|---|
| `show_org_chart` | "show me the organization chart" / «نمودار سازمانی را نشان بده» | member of active org | read |
| `show_unit` | "who is in the IT unit?" / «چه کسانی در واحد IT هستند؟» | member | read |
| `who_manages` | "who manages Support?" | member | read |
| `switch_org` | "switch to Pars Support" | member of target org | context |
| `remember_fact`, `forget_fact` | "remember my usual warehouse is Tehran-1" · "forget that" / «یادآوری کن انبار معمول من تهران-۱ است» | member (own memory; org facts: org scope) | write+confirm |
| `add_organization` | "add a new organization named X" / «یک سازمان جدید اضافه کن» | platform_admin | write+confirm |
| `add_unit` | "add Data unit under IT" | org_admin | write+confirm |
| `add_person` | "add person Sara with email …" (creates global Person or links existing by email) | org_admin | write+confirm |
| `assign_person` | "add Sara to IT unit as expert" / «سارا را به واحد IT به‌عنوان متخصص اضافه کن» | org_admin (unit_manager: own unit only) | write+confirm |
| `set_unit_manager` | "make Ali manager of Support" | org_admin | write+confirm |
| `add_category` | "add category Facilities" | org_admin | write+confirm |
| `assign_workflow` | "assign IT Purchase Flow v3 to Pars IT category" (Phase 11, after library editing exists) | platform_admin (global wf) / org_admin (own wf) | write+confirm |
| `explain_flow`, `show_my_requests`, `draft_request`… | registered in their phases | per intent | per intent |

## 3. Module layout (modular monolith; extraction points marked)

```text
backend/app/
  shared/           # errors, clock, amount, current-person/active-org context port
  organizations/    # organizations, units, persons, assignments, categories  (Phase 2)
  access/           # accounts/auth                                    (Phase 15)
  catalog/          # items, warehouses, stock       (Phases 2, 10, 14) → inventory service Phase 19
  requests/         # purchase requests + lines                         (Phase 5)
  workflow/         # library, versions, assignments, validator, engine (Phases 2 seed, 6, 10, 11)
  command_engine/   # intent registry, EN/FA normalization, entity resolution,
                    # RBAC gate, ChatRouter, routing telemetry         (Phases 3, 4, 13)
  ai_assistant/     # LLM provider port + fake/real adapters, extraction,
                    # classification, flow-edit + command proposals     (Phases 7, 8, 12, 13)
  notifications/    # in-app notifications, reminders                   (Phase 16) → service Phase 18
benchmarks/         # golden JSONL (command_routing bilingual, extraction, classification, flow_edit…), runner, results
frontend/src/       # two-column shell (right chat / left workspace), org switcher,
                    # workspace renderers (chart/graph/tables/cards), command emitters
infrastructure/     # compose profiles, kafka, grafana, k6, k8s
```

Clean-architecture rule per module: `domain/` (zero framework imports) → `application/` → `infrastructure/` → `interfaces/`. All tenant tables carry `organization_id`; global tables are only `persons`, `accounts`, and library `workflows(scope=global)`.

```mermaid
flowchart LR
  UI[Next.js UI<br/>RIGHT: chat commands · LEFT: answers chart/graph/cards] -->|ALL actions via ChatRouter| CORE[Modular monolith<br/>organizations · command_engine · requests · workflow · catalog]
  CORE -->|unmatched only, Phase 13+| LLM[LLM port: fake → real]
  CORE --> DB[(PostgreSQL)]
  CORE -->|outbox Phase 17+| K[Kafka]
  K --> NOTIF[Notification svc · Phase 18]
  CORE <-->|stock API/events Phase 19| INV[Inventory svc]
```

---

## 4. Phases — goal / build / UI test / checkpoint / learn / done-when (split points named)

> **Teaching guides:** one guide per phase lives alongside this file in `.docs/` as `phase-NN-*.md` (Phase 0–23, linked from `README.md`). Each guide explains the concepts, build steps, exact UI test, and done-when checklist for its phase — read and complete them in order, never batching phases (§5).

### Phase 0 — PurchaseFlow + README
- Build: PurchaseFlow from the start; write `README.md` per §0 (multi-org + assignment model, command-engine section with routing diagram, seeded flows, phase table unchecked, quickstart).
- UI test: README renders as the PurchaseFlow contract. **Done when:** a reader can state the tenancy + routing models from the README alone.

### Phase 1 — Runnable skeleton (Compose + health + chat shell, fake echo)
- Build: layout above; compose (postgres, redis, backend, frontend) — one portable `compose.yml` runnable via Docker Compose **or** Podman Compose (`podman compose` / `podman-compose`); `/health`; shell is the fixed **two-column layout: right = chat** (transcript + input, always visible), **left = tabbed answer workspace** (tab strip + panels — **each tab is one conversation** with its own transcript and answers; empty-state placeholder tab this phase; tabs are UI-only state, chat requests carry `conversation_id`); top nav (Organization Chart, Requests, Inbox, Flow, Benchmarks) contains **command launchers only** — clicking one posts that section's typed command into the right chat (real answers from Phase 3; this phase the fake provider echoes them); chat shell posts to `/api/chat/echo` via `FakeLLMProvider` behind provider port; header placeholders for "Act as person" + active-org (wired Phase 2/3).
- UI test: cold `docker compose up --build` **or** `podman compose up --build` → health green; chat echo returns structured reply; backend stopped → error state, no white screen.
- Learn: Compose DNS/env (identical under both runtimes), dependency inversion before real AI. **Split:** compose+health, then chat shell. **Done when:** clean-clone one-command startup under either runtime; `.env.example` only.

### Phase 2 — Multi-org foundation: organizations, units, persons, assignments, ORM + chart UI
- Build: `organizations` + minimal `workflow` tables (workflows, workflow_versions, workflow_assignments) + `catalog` skeleton (warehouses, items, stock quantities); Alembic initial migration; seed **two organizations** (fictional: "Nikan Industrial Group", "Pars Support Co") each with unit trees (IT/Support/Operations…), per-org categories (Org2 adds custom "Facilities"), warehouses per unit; global persons incl. **Sara assigned in 3 places** (Org1 IT as expert, Org1 Support as warehouse_manager, Org2 IT as expert) and a platform_admin person; library workflows seeded (IT/Support/General graph JSON v1) + assignments binding each org×category to a version (Org2 IT deliberately on an older/different version to prove per-org divergence); "Act as person" switcher sets current person + active org (only orgs where person holds assignments); **Organization Chart component rendered in the left workspace** (direct component proof this phase — Phase 3 re-routes its entry through chat commands and removes the direct path): unit tree with manager edges, persons listed under every unit of their assignments with role badges.
- UI test: switch active org → chart, warehouses, categories all change context; Sara appears under two units in Org1 and again in Org2; person with no Org2 assignment cannot select Org2 (option absent/disabled).
- Learn: tenancy scoping, many-to-many via assignment entity (not a join table — it carries roles/title), tree rendering from `parent_id`.
- **Done when:** automated test asserts every tenant query path filters by org (cross-org id lookup → 404).

### Phase 3 — Deterministic command engine v1: read commands + chart-through-chat
- Build: `command_engine` module: normalization (EN+FA rules §2), intent registry with read intents from §2 (`show_org_chart`, `show_unit`, `who_manages`, `switch_org`, `show_warehouses`), entity resolution (unit/org/person names+aliases with §2 precedence — explicit entity → **this conversation's history** → active org; ambiguity → option buttons; no tab intents — tabs are UI-only), RBAC read gate, `ChatRouter` (button → rule → *unmatched response for now*: "I didn't understand — try one of these" + suggestion chips; LLM fallback arrives Phase 13) keyed by `conversation_id` (one conversation per tab; answers render in the same conversation), routing telemetry events (incl. `conversation_id`) stored; **every nav item is a command launcher** (Organization Chart → `show_org_chart`, Requests → `show_requests`, Inbox → `show_inbox`, Flow → `show_flow`, Benchmarks → `show_benchmarks` — later sections register theirs the same way) posting its typed command into the active conversation's chat; answers render in that conversation's left workspace; every launcher-driven execution is visible in the transcript with its `rule · no LLM` chip.
- UI test: click Organization Chart nav → right chat shows the typed command, left workspace renders the chart in the current conversation (identical data to the Phase 2 chart component); type «نمودار سازمانی را نشان بده» → same result in this conversation, chip shows rule routing; type "who is in the IT unit?" → member list; type "who is in the Data unit?" when two orgs… in active org ambiguity → options; type nonsense → suggestions, no LLM call logged. **Conversation-context proof:** in one conversation, type "show the IT unit" then the implicit "who manages this unit?" → resolves against the IT unit *from this conversation's history*; start a **new tab/conversation** and type the identical sentence → no unit in this conversation's history → clarification options (tabs themselves never reach the backend — only the new `conversation_id` does, and switching tabs back returns to the first conversation untouched).
- Learn: deterministic NLP (normalization/token patterns), slot filling, why entity resolution belongs in backend data not the model.
- **Split:** normalization+registry+`show_org_chart` first; remaining read intents second. **Done when:** automated routing tests cover ≥2 EN + ≥2 FA phrasings per intent and the ambiguity path, **and** a frontend audit shows no component fetching domain endpoints directly (chat endpoint + health only).

### Phase 4 — Deterministic write commands: add org/unit/person/assignment/manager/category
- Build: write intents from §2 registry (`add_organization` platform_admin only, `add_unit`, `add_person`, `assign_person`, `set_unit_manager`, `add_category`) — each: rule parse → entity resolution → permission check (tiered RBAC §0; unit_manager scoped to own unit) → **confirmation card** (human-readable summary of typed slots, e.g. "Create Person Sara <sara@…> + assignment Org1/IT roles=[expert]") → Confirm executes existing application use-cases (no chat-only logic paths) → structured success response + chart refresh prompt/push; audit entries for every write command (actor, intent, slots, source=rule). Person search for `assign_person`: exact email/id match links existing global Person; name-only ambiguity → options (adopted default, §6 Q1).
- UI test: as platform_admin chat FA+EN "add a new organization named …" → confirmation card → Confirm → org exists, switcher gains it only after assignment; as org_admin "add Sara to Support unit as warehouse_manager" (Sara already in IT) → confirm → chart shows Sara in both units; as plain member same command → RBAC refusal with required-role message; Cancel on a confirmation → nothing persisted (verify via chart + DB count).
- Checkpoint: routing-test fixtures (pytest) quantify rule coverage on a growing command corpus — the dataset later becomes the `command_routing` benchmark (Phase 7).
- Learn: command-pattern with confirmation, permission gates independent of parser, audit-as.requirement.
- **Split:** `add_organization/add_unit` first; person/assignment commands second. **Done when:** no write intent executes without confirmation + permission + audit (automated negative tests).

### Phase 5 — Purchase requests (manual form, org-scoped)
- Build: `requests` module: create (active org fixed from context, category select from org's categories, lines vs org catalog, reason/urgency), list (mine, org-scoped), detail; status `draft`; submit button shows resolved workflow preview (org×category assignment → workflow name/version; **no assignment → submit blocked with admin-action message**); submit flips to `in_flow` and pins version (engine next phase replaces the no-op advancement).
- UI test: in Org1 create IT request → submit preview names Org1's IT workflow; switch to Org2 (as member there) → submit preview names Org2's different IT version; Org2 custom category "Facilities" requestable only in Org2.
- Learn: context-derived tenancy (never trust client-sent org_id), assignment resolution at submit. **Done when:** cross-org request access by id → 404 in tests.

### Phase 6 — Workflow engine v1: linear execution of the *assigned* version, inbox, stepper
- Build: engine `advance()` over pinned version graph (linear subset): StepInstances activated with eligible persons resolved from assignments (role match in request org, actor ≠ requester), approve/reject(+comment required), inbox for current person (steps where they are eligible), stepper on detail; completion → request fulfilled/rejected per end node by then present in seed graphs (linearized seed v1: direct_manager → it_manager → end).
- UI test: Sara submits in Org1 → her Org1 manager approves (switch person) → IT manager approves → fulfilled with history; Org2 request follows Org2's assigned graph (–different approver order visible in stepper); requester attempting to approve own step via API → segregation error.
- Learn: graph execution semantics, eligibility resolution, pinning. **Split:** engine+inbox, then stepper. **Done when:** out-of-order advance impossible (test); pinned version unchanged if assignment later changes (test in Phase 11).

### Phase 7 — Benchmark harness + `command_routing` suite + fake-provider intelligence
- Build: runner CLI (`--suite <name> --provider fake|real|rules`) → versioned golden JSONL → timestamped results JSON (dataset version, source, metrics: per-suite accuracy; for `command_routing`: intent accuracy EN+FA separately, entity-slot accuracy, **rule-hit rate, misroute rate, simulated LLM-fallback rate**); suites seeded: `command_routing` (~30 commands incl. Persian, from Phases 3–4 corpus), `item_extraction`, `classification`, `flow_edit` (command shapes used Phase 12); `FakeLLMProvider` gains deterministic extraction/classification rules; `show_benchmarks` command renders the benchmarks answer (incl. routing panel: hit-rate dial + recent `CommandRouted` log) in the left workspace.
- UI test: run suites → left workspace benchmarks answer shows rows per suite + routing hit-rate; corrupt one golden label → failure names the case; the answer's recent-routing log matches chat chips from Phase 3/4 usage.
- Learn: benchmarks as regression suites, routing telemetry → dataset flywheel. **Done when:** breaking a normalization rule (test-only) visibly drops FA routing accuracy.

### Phase 8 — AI-assisted request drafting (fake provider, manual confirmation preserved)
- Build: `draft_from_text` in active org: fake provider extracts lines from org catalog (names/aliases+qty), proposes category, flags unknown items as free-text lines; "Describe your request" → prefilled **draft** form; save via Phase 5 flow only.
- UI test: paste EN and FA request texts → drafts prefilled correctly-ish, unknowns flagged, edit+save works; nonsense → clarifications, no corrupt draft.
- Learn: drafter/saver boundary, catalog-grounded extraction. **Done when:** extraction/classification suites pass through the same interface the UI uses.

### Phase 9 — Flow graph visualization + assignment overlay
- Build: React Flow canvas for any `workflow_version`; Flow workspace answer (via `show_flow` command): library list → version picker → graph; assignment chips on graph ("Org1·IT active since…, Org2·IT on v2"); request detail overlays step states on the pinned version's graph.
- UI test: open Org1 IT workflow → graph + its assignment chips; open in-flight request → current node highlighted, history tooltips; switching active org re-scopes assignments shown.
- Learn: graph-as-data rendering, pure render function of (version, instances). **Done when:** component test on fixture graph passes.

### Phase 10 — Branches, conditions, stock check: seeded workflows v2 (per-org variants)
- Build: publish v2 graphs for library workflows (full §1 flow: category condition, expert stock-check with live stock, amount condition → CTO skipped-or-pending, issue path); assign Org1 and Org2 different versions to prove divergence; stock admin UI (adjust qty w/ reason, per warehouse in active org); condition evaluation purely backend-deterministic; `expert_review` inbox action shows stock + In-stock/Must-buy buttons.
- UI test: the three scripted runs (in-stock issue; buy below threshold CTO skipped; buy above threshold CTO blocks) in Org1; same item in Org2 follows Org2's version (e.g. extra approval visible in graph/stepper).
- Learn: branch/skip semantics, outcome steps, version divergence across tenants. **Done when:** engine tests cover branch+skip+pinning under reassignment.

### Phase 11 — Workflow editing (manual) + assignment management commands
- Build: draft clone + node-list editor (six types, role/title/condition fields) with live graph preview; domain graph validator (single start/end, reachability, no orphans, approval roles present, condition branches complete); publish → new immutable version; **assignment upgrade explicit** (reassign org×category to new version; in-flight requests stay pinned); register `assign_workflow` chat intent (§2) + `show_assignments` read intent, both confirmation+RBAC gated; manual fallback editor remains alongside chat editing.
- UI test: clone Org1 IT v2→draft, raise threshold → publish v3 (nothing changes for orgs) → chat `assign_workflow` Org1 IT→v3 with confirm card → new requests use v3, in-flight stays v2; invalid graph (orphan node) publish blocked with listed errors.
- Learn: draft/published lifecycle, assignment-vs-version separation. **Split:** editor first, chat assignment second. **Done when:** pinning test (in-flight unaffected by publish+reassign) passes.

### Phase 12 — AI flow editing via chat (fake parser): proposal → diff → publish
- Build: `propose_flow_edit(command, workflow_version)` fake rule-parser → structured ops (`insert_node`, `remove_node`, `set_condition`, `change_role`); apply to draft copy → validator + policy rules (start/end immutable; last pre-purchase approval cannot be removed; only workflow owners/platform_admin as §2) → chat proposal card + **graph diff preview** (added/changed/removed highlights) → Publish via Phase 11 path only.
- UI test: admin: "Add CTO approval for purchases over 500M on the IT flow" → diff preview → Publish → assignment still points at old version until explicit upgrade (show both states); "Remove all approvals" → policy refusal, graph unchanged; member attempt → refused pre-parse.
- Learn: NL→ops parsing, diffing, policy-as-code. **Done when:** `flow_edit` suite scores fake parser on the Benchmarks workspace answer.

### Phase 13 — Real LLM provider + LLM fallback routing + safety (env-switched)
- Build: real adapter (OpenAI-compatible, env key/model/base, timeouts, schema-validated structured output, fail-soft to manual UI); **ChatRouter fallback**: unmatched text → provider proposes `{intent, slots}` (any registered intent incl. flow-edit ops and request drafting) → same entity-resolution/RBAC/confirmation pipeline; provider latency/cost recorded per routing event; suites run fake-vs-real (+ `rules` for command_routing) with side-by-side accuracy/latency/cost (nulls never fabricated); **long-term memory store** (`memories`: person_id, nullable organization_id, fact text/key, source conversation_id — keyed by person/org, never by one conversation; `remember_fact`/`forget_fact` intents, write+confirm, auditable; read back as default-only resolution context per §2, never overriding explicit text or DB facts); **safety suite**: forbidden flow edits + permission-escalation commands must be refused regardless of source.
- UI test: with real provider an unseen phrasing ("draw me the org structure") routes via LLM proposal → confirm (if write) → executes, transcript chip shows `AI proposal`; bad API key → fallback message, rule commands unaffected; Benchmarks shows rule-hit-rate delta when LLM enabled.
- Learn: layered routing economics (measure % queries never reaching LLM), structured-output validation, fail-soft design. **Done when:** CI benchmarks use fake/rules only; safety suite 100% refusal.

### Phase 14 — Close the loop: receive + issue, stock movements ledger
- Build: post-purchase *Mark received* (stock += per line), issue (stock −=, underflow blocked), movements history (warehouse, item, in/out, request ref, actor) in active org; fulfilled only after issue.
- UI test: full buy-path in Org1 → receive → stock up → issue → stock down + fulfilled + movements linked; over-issue attempt blocked with message.
- Learn: inventory-as-movements. **Done when:** stock ≥ 0 invariant tested via UI + API.

### Phase 15 — Real auth (replace "Act as")
- Build: Account↔Person login (register/login, hashing, JWT), `platform_admin` flag; active-org context from person's assignments (switcher = only member orgs); server-side RBAC everywhere (switcher becomes dev-env-only bypass, off by default); seed demo logins documented.
- UI test: login Sara → Org1/Org2 contexts only where assigned; cross-org URL tampering → 404; member runs `add_organization` → refusal (rule path, no LLM); logout → login redirect.
- Learn: authN/authZ split, context tenancy. **Done when:** no endpoint trusts client-sent person/org ids (audit + tests).

### Phase 16 — Notifications + reminders (Celery/Redis)
- Build: notifications on step activation/decision/end (bell UI), beat reminders for long-pending steps (org-configurable thresholds), email stub adapter; exactly-one notification per step event (unique keys).
- UI test: submit → manager notified; short threshold → reminder arrives; approve → notifications resolve; worker kill/restart mid-reminder → no duplicates.
- Learn: at-least-once handling, scheduling. **Done when:** duplicate-suppression test green.

### Phase 17 — Outbox + Kafka producer (invisible change)
- Build: outbox table (same TX as writes incl. command executions), relay → KRaft single-node Kafka; events `org.created.v1`, `assignment.created.v1`, `purchase_request.submitted.v1`, `step.decided.v1`, `purchase_request.closed.v1` (ids + correlation id only); Kafka console tooling in compose.
- UI test: repeat golden paths (chat add-person, request lifecycle) → events match 1:1 logically; relay stopped → writes queue → restart flushes without loss.
- Learn: outbox/dual-write, versioned event schemas. **Done when:** atomicity test (forced failure → neither or both rows) passes.

### Phase 18 — Extract Notification service
- Build: notifications module → own compose service consuming Kafka (idempotent by event id, DLQ + redrive doc); core bell/list calls its API; runbook drill.
- UI test: Phase 16 script unchanged; stop service → flows continue, bell degraded-state; restart → backfill, no duplicates.
- Learn: async extraction, degradation design. **Done when:** full lifecycle works with service down (drill logged).

### Phase 19 — Extract Inventory service
- Build: catalog/warehouses/stock → own service; core lines snapshot item names; stock-check uses sync API w/ timeout + manual-override fallback (`manual_override` flagged); stock events published.
- UI test: Phase 14 script via service; stop service → expert manual-count path works, override visible in history; restart → counts consistent.
- Learn: sync/async mix, snapshot-vs-reference. **Done when:** core contains zero inventory-table access (port-only).

### Phase 20 — Observability (Prometheus/Grafana/OTel, compose profile)
- Build: RED metrics per route/intent, routing-source counters (rule vs LLM — your cost-saving proof on a dashboard), engine/provider latency, consumer lag; traces with correlation propagation over Kafka headers; Grafana provisioning-as-code (API, workflow, routing-economics, Kafka dashboards).
- UI test: run golden paths → dashboards move; LLM-fallback disabled-env run → routing dashboard shows 0 LLM calls with rules still succeeding; bad-provider error → spike + trace.
- Learn: metrics/trace/log roles, SLO readouts. **Done when:** dashboards exist from code only.

### Phase 21 — k6 baselines (multi-org, honest)
- Build: scenarios: chat read commands (rule path), submit burst across orgs, inbox polling, graph fetch; cross-org isolation asserted post-run (no leaked records); fix-one-bottleneck loop documented.
- UI test: during run UI usable; post-run counts sane; Grafana shape matches load.
- Learn: percentile latency, saturation. **Done when:** README gains only measured numbers with scenario notes.

### Phase 22 — Kubernetes (k3d): same containers, declarative
- Build: manifests for frontend/core/inventory/notifications/worker; Ingress; ConfigMaps/Secrets; probes tied to readiness semantics; resource limits; Postgres/Kafka external for now (explicit boundary); deploy/rollback runbook.
- UI test: golden path via ingress (login → chat add person → request → approvals → issue → notification); rollout restart/undo safe.
- Learn: Deployments/Services/Ingress, config split. **Split:** core+frontend, then rest. **Done when:** clean k3d reproduces demo from runbook alone.

### Phase 23 — Scaling drills + hardening
- Build: HPA on measured bottleneck (Phase 21), pod-kill drills (inventory fallback, notification backfill, core restart), security checklist (non-root, secrets handling).
- UI test: under scripted multi-org load pods scale, zero lost/duplicated steps; each drill's UI degradation matches runbook.
- Learn: statelessness, blast radius. **Done when:** drills repeatable from runbook text alone.

### Stretch backlog (own mini-plans when reached)
- Similar-request detection via embeddings (first semantic feature; Recall@K benchmark later — never for permissions/graph edits).
- Custom per-org categories UI polish + category merge tooling; specific-user step assignment/delegation.
- Persistent per-node due-date timers in engine; Kafka/Postgres operators on K8s; CI pipeline (tests + fake/rules benchmark smoke + image builds).
- Conversation history list / switcher and opening the same conversation in two tabs with live sync (tabs are UI-only; until then one conversation per tab).

## 5. Cross-phase rules

- Per phase: teach → user implements → UI script → automated tests → benchmark if listed → learning-log paragraph. Never batch phases; README status table updated each phase (measured numbers only).
- **UI invariant (enforced every phase):** right column chat / left column tabbed answers (**each tab = one conversation**, UI-only tab state; the backend sees `conversation_id`, never tabs — §0/§2); every nav link, button, and form submit emits a visible typed command executed via `ChatRouter`; no direct domain-endpoint calls from frontend components (chat + health only — verified by the Phase 3 audit and re-checked whenever a new workspace component lands). Sole local-state exceptions: tab switching/closing/opening and unsaved editor state — tabs are never chat commands.
- Tenancy invariant: queries always scoped by active org (or platform_admin global views explicitly); person visibility: org-scoped search returns assigned persons, exact-email lookup may link a global person (adopted, §6 Q1).
- Amounts `Decimal` IRR; threshold lives in graph condition values (per version), never global settings.
- LLM never executes: every AI output is a proposal re-entering entity-resolution + RBAC + confirmation; rule/button paths never call the LLM (verified by routing telemetry + Phase 20 dashboard).

## 6. Adopted defaults / open questions

1. **Person linking privacy (Phase 4):** org_admin may link an existing global Person by exact email; name-only search limited to persons already assigned in the org. Confirm acceptable vs stricter isolation.
2. **Triage mismatch (Phase 10):** expert confirms/rejects submitted category; re-categorization (which would change pinned assignment) is out of scope v1.
3. **Real LLM provider (Phase 13):** OpenAI-compatible via env; bilingual quality + cost decided by benchmark results.
4. **UI language:** English labels, bilingual commands/seed dialog (Phase 3 datasets in EN+FA).
5. **Auth:** email/password + JWT (Phase 15); SSO out of scope.
6. **Kubernetes:** local k3d, plain manifests (Phase 22); cloud out of scope.
7. **Tabs/conversations:** one conversation per tab, tabs UI-only (backend sees `conversation_id`); same-conversation-in-two-tabs + history list deferred to stretch backlog. **Long-term memory** (cross-conversation, per-person/org-scoped facts) is built in Phase 13 with the real LLM provider; the store's keying must never depend on a single conversation.
