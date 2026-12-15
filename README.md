# PurchaseFlow

**AI-assisted purchase requests across organizations**

> Purchase requests that flow through a living graph — reshaped by conversation.

PurchaseFlow is a multi-organization purchase-request system. Employees describe the goods they need; each request travels through a versioned approval workflow assigned to their organization and request category; experts check the relevant warehouses (IT, Support, …); goods are issued from stock when available, otherwise purchased — escalating to senior approval as the amount grows.

The interface is a **fixed two-column layout**:

- **Right column — text chat.** Every action starts here as a visible typed command.
- **Left column — answer workspace, organized by tabs.** Charts, tables, organization charts, and workflow graphs render here. Each **tab is one conversation**: it has its own chat transcript (right) and its own answers (left). The user can keep several conversation tabs open and switch between them; exactly one tab is visible at a time. Tabs are a **UI-only** concept — the backend never sees tabs, only `conversation_id`s. (Opening the *same* conversation in two tabs simultaneously, and a conversation-history list, are deferred features.)

There is no conventional page navigation. Every nav link, button, and form submit emits a typed command into the right-side chat and executes through the same backend command engine. For example, asking *"What items did I approve this week?"* shows that command in the chat transcript and renders the approval chart on the left. The transcript is therefore a complete audit of everything the user did.

**Each tab is a conversation; the active tab is UI-only.** Every chat message carries only its `conversation_id` (plus the global active organization/person context) to the command engine — never a tab id or tab widget state. Entity resolution order is fixed: (1) an entity named explicitly in the text wins (`show request REQ-12`); (2) otherwise implicit references resolve against **this conversation's own history** (`approve it` approves the request named earlier *in the same conversation*; `who manages this unit?` uses the unit discussed earlier in it); (3) otherwise long-term-memory defaults and the global active organization/person context apply. If the target is still missing or ambiguous, the engine asks with options — it never guesses. Answers render inside the same conversation (the frontend routes by `conversation_id`), and the transcript chip shows the routing source, e.g. `rule · no LLM`. Switching or closing tabs is local UI state (like scrolling): no backend call, no chat command.

**Long-term memory (cross-conversation).** Separate from any single conversation transcript, the system keeps persistent memory per person (organization-scoped where the fact is org-specific): facts and preferences the user asked it to remember (e.g. usual warehouse, default category). Memory is read as *default context only* in step (3) above — it never overrides explicit text or database facts, it is permission-checked like any data, it is written only through confirmed commands (`remember …` / `forget …`, Phase 13), and it survives across conversations, tabs, and restarts. A conversation is ephemeral working context; memory is the curated, durable layer.

---

## Key ideas

### 1. Multi-organization by design

One deployment hosts many organizations. Every tenant record (units, warehouses, items, requests, stock) is scoped to an organization, and the UI/chat always operates in an **active organization** context.

### 2. One person, many places

A `Person` is the human being. Through **Assignments** — *(person, organization, unit, roles, title)* — the same person can hold several seats at once: Sara can be an IT expert in Organization A, a backup warehouse manager in A's Support unit, and a member of Organization B, all without duplicate records. The organization chart shows a person under every unit where they hold an assignment. Permissions derive only from assignments in the active organization, plus a global `platform_admin` flag for system operators.

### 3. A workflow library, assigned per organization × category

Approval flows are reusable, versioned graphs in a library. A **WorkflowAssignment** binds one category (IT, Support, General, or an organization's custom category) in one organization to exactly one published workflow version. The same workflow can serve many organizations; different organizations can run different versions for the same category. Publishing a new version never silently changes an organization — reassignment is explicit — and requests already in flight stay pinned to the version they started on.

### 4. Deterministic commands first, LLM last

Known commands never touch an LLM. Typed text (English or Persian) and UI controls route through a deterministic rule engine:

```mermaid
flowchart LR
  A[Typed text or UI button] --> B[Rule matching<br/>EN + FA patterns]
  B -->|matched| C[Resolve entities<br/>in active organization]
  B -->|no match| D[LLM proposal<br/>same structured command]
  D --> C
  C --> E{Permission check<br/>tiered RBAC}
  E -->|denied| F[Refusal with required role]
  E -->|allowed| G{Write command?}
  G -->|read| H[Execute · render answer on left]
  G -->|write| I[Confirmation card in chat]
  I -->|confirmed| J[Execute use-case · audit entry]
```

Every execution is labeled in the transcript (`rule · no LLM` or `AI proposal`). Routing telemetry (rule-hit rate, misroutes, LLM-fallback rate, latency) is measured continuously, so "reduce LLM use and speed" is a number, not a slogan.

Example commands:

| Intent | English | فارسی |
|---|---|---|
| Show organization chart | `show me the organization chart` | «نمودار سازمانی را نشان بده» |
| Add a unit | `add a Data unit under IT` | «یک واحد داده زیر واحد IT اضافه کن» |
| Assign a person | `add Sara to the IT unit as expert` | «سارا را به واحد IT به‌عنوان متخصص اضافه کن» |
| Switch organization | `switch to Pars Support` | «به سازمان پارس سوییچ کن» |
| Long-term memory (Phase 13) | `remember my usual warehouse is Tehran-1` · `forget that` | «یادآوری کن انبار معمول من تهران-۱ است» · «آن را فراموش کن» |

### 5. AI can reshape the flow — safely

Users can change approval flows through chat (*"Add CTO approval for purchases over 500M on the IT flow"*). The AI never edits production rules directly. It proposes structured graph operations; the backend validates the graph (single start/end, no orphans, mandatory approvals cannot be removed) and checks policy; the UI shows a diff preview on the flow graph; only after explicit confirmation is a **new version** published. In-flight requests are unaffected.

### 6. Deterministic backend for money-path decisions

Stock quantities, amount thresholds, category assignment, and approval routing are computed by deterministic backend services. The LLM's job is understanding intent and proposing structured actions — never inventing numbers or silently writing records.

---

## Default seeded flow

```mermaid
flowchart TD
  A[Employee submits request<br/>in active organization] --> B[Direct manager approves]
  B --> C[Expert confirms category<br/>IT / Support / …]
  C --> D{Category}
  D -->|IT| E[IT expert checks<br/>IT warehouse stock]
  D -->|Support| F[Support warehouse manager<br/>checks stock]
  E -->|in stock| G[Warehouse manager issues goods]
  F -->|in stock| G
  E -->|must buy| H[IT manager approves purchase]
  F -->|must buy| H2[Support manager approves purchase]
  H --> I{Amount over threshold?}
  H2 --> I
  I -->|yes| J[CTO approves]
  I -->|no| K[Procurement purchases]
  J --> K
  K --> G
  G --> L[Request fulfilled]
  B -.->|reject with comment| M[Request rejected]
  H -.->|reject with comment| M
  H2 -.->|reject with comment| M
```

Purchase approval is **category-scoped**: an IT request that must be bought is approved by the **IT manager**, a Support request that must be bought by the **Support manager** (manager of the Support unit) — never cross-category. Both branches then share the amount-threshold check (CTO approval over threshold) before procurement.

Each organization × category slot can be assigned a different version of these flows.

---

## Architecture evolution

PurchaseFlow is built incrementally — working, UI-testable software at every phase:

| Stage | What you learn |
|---|---|
| Modular monolith (DDD bounded contexts, clean architecture) | Domain modeling, tenancy, deterministic command engine |
| Background jobs + transactional outbox + Kafka | Async processing without losing writes |
| Extracted services (notifications, inventory) | Event-driven microservices, failure isolation |
| Prometheus / Grafana / OpenTelemetry + k6 | Observability and measured load behavior |
| Kubernetes (local k3d) | Declarative deployment, scaling drills |

Planned stack: Next.js + TypeScript frontend · Python + FastAPI backend · PostgreSQL · Redis/Celery · Kafka (KRaft) · Docker Compose / Podman Compose (same `compose.yml`, either runtime) → Kubernetes · Prometheus/Grafana · k6.

---

## Repository structure (planned)

```text
purchaseflow/
├── backend/            # Python API (modular monolith, extracted services later)
├── frontend/           # Next.js two-column chat UI
├── benchmarks/         # golden datasets, suites, measured results
├── infrastructure/     # compose profiles, kafka, grafana, k6, k8s manifests
├── .docs/               # phase guides and the master plan
└── README.md
```

## Roadmap

- [x] **Phase 0** — PurchaseFlow + README
- [ ] **Phase 1** — Runnable skeleton (Docker Compose / Podman Compose, health UI, chat shell)
- [ ] **Phase 2** — Multi-org foundation: organizations, units, persons, assignments, chart
- [ ] **Phase 3** — Deterministic command engine v1: read commands, chart through chat
- [ ] **Phase 4** — Deterministic write commands: add org/unit/person, assignments, managers
- [ ] **Phase 5** — Purchase requests (manual form, org-scoped)
- [ ] **Phase 6** — Workflow engine v1 over assigned versions, inbox, stepper
- [ ] **Phase 7** — Benchmark harness (`command_routing`, extraction, classification, flow-edit)
- [ ] **Phase 8** — AI-assisted request drafting (fake provider)
- [ ] **Phase 9** — Flow graph visualization + assignment overlay
- [ ] **Phase 10** — Branches, conditions, stock checks (seeded workflows v2)
- [ ] **Phase 11** — Manual workflow editing, validation, publish; assignment commands
- [ ] **Phase 12** — AI flow editing via chat: proposal → diff → publish (fake provider)
- [ ] **Phase 13** — Real LLM provider + LLM fallback routing + safety suite
- [ ] **Phase 14** — Receive & issue goods; stock movement ledger
- [ ] **Phase 15** — Real authentication (replace demo switcher)
- [ ] **Phase 16** — Notifications + pending-step reminders (Celery)
- [ ] **Phase 17** — Transactional outbox + Kafka producer
- [ ] **Phase 18** — Extract Notification service
- [ ] **Phase 19** — Extract Inventory service
- [ ] **Phase 20** — Observability: Prometheus, Grafana, OpenTelemetry
- [ ] **Phase 21** — k6 load baselines (measured results only)
- [ ] **Phase 22** — Kubernetes (k3d): deployments, ingress, probes
- [ ] **Phase 23** — Scaling drills and hardening

Full step-by-step phase specifications: [`.docs/purchaseflow-plan.md`](.docs/purchaseflow-plan.md). Per-phase teaching guides live in `.docs/` and are read in order, one phase at a time:
[Phase 0](.docs/phase-00-purchaseflow-and-readme.md) ·
[Phase 1](.docs/phase-01-runnable-skeleton.md) ·
[Phase 2](.docs/phase-02-multi-org-foundation.md) ·
[Phase 3](.docs/phase-03-command-engine-read.md) ·
[Phase 4](.docs/phase-04-command-engine-write.md) ·
[Phase 5](.docs/phase-05-purchase-requests.md) ·
[Phase 6](.docs/phase-06-workflow-engine-v1.md) ·
[Phase 7](.docs/phase-07-benchmark-harness.md) ·
[Phase 8](.docs/phase-08-ai-request-drafting.md) ·
[Phase 9](.docs/phase-09-flow-visualization.md) ·
[Phase 10](.docs/phase-10-branches-conditions-stock.md) ·
[Phase 11](.docs/phase-11-workflow-editing-manual.md) ·
[Phase 12](.docs/phase-12-ai-flow-editing.md) ·
[Phase 13](.docs/phase-13-real-llm-fallback.md) ·
[Phase 14](.docs/phase-14-receive-and-issue.md) ·
[Phase 15](.docs/phase-15-real-auth.md) ·
[Phase 16](.docs/phase-16-notifications-reminders.md) ·
[Phase 17](.docs/phase-17-outbox-kafka.md) ·
[Phase 18](.docs/phase-18-notification-service.md) ·
[Phase 19](.docs/phase-19-inventory-service.md) ·
[Phase 20](.docs/phase-20-observability.md) ·
[Phase 21](.docs/phase-21-k6-baselines.md) ·
[Phase 22](.docs/phase-22-kubernetes-k3d.md) ·
[Phase 23](.docs/phase-23-scaling-hardening.md).

## Quick start

Available after Phase 1. Docker **or** Podman — the same `compose.yml` works with either; pick one runtime and use its column everywhere:

**Prerequisite (Podman only):** `podman compose` delegates to an external provider that is not bundled with Podman. Install one first, e.g. `pipx install podman-compose` (then the command is `podman-compose`) or `pip install --user podman-compose`. On Linux there is no daemon to start — Podman is daemonless/rootless by default.

```bash
# --- Docker ---
docker compose up --build

# --- Podman (either spelling, same compose file) ---
podman compose up --build      # if podman-compose is the configured provider
podman-compose up --build      # direct binary name
```

Then open the web UI — everything is driven from the right-side chat.

Everyday equivalents (replace `docker` with `podman` / `docker compose` with `podman compose`): `ps`, `logs -f <service>`, `exec <service> sh`, `down`, `down -v` (wipes volumes), `build`, `pull`, `restart`. Images: `build` accepts the same `Dockerfile` (Podman also accepts a `Containerfile`, preferred if present); `run`/`ps`/`images`/`volume ls`/`network ls`/`inspect`/`rm`/`rmi` are drop-in.

## Benchmarks

AI features are measured from the first phases; results are published only when measured.

| Suite | Measures |
|---|---|
| `command_routing` | Intent/entity accuracy (EN + FA), rule-hit rate, LLM-fallback rate, latency |
| `item_extraction` | Items + quantities extracted from free-text requests |
| `classification` | Request category accuracy (IT / Support / General / custom) |
| `flow_edit` | NL flow-edit commands → correct graph operations; safety refusals |
| `financial_qa`-style request queries | Correctness of deterministic answers rendered from real data |

**No benchmark results yet** — datasets and the harness land in Phase 7; measured numbers will be added here with dataset versions and provider/configuration notes.

## Status

PurchaseFlow is a learning project under active development: the user writes the code with AI assistance, one small UI-testable phase at a time. The objective is a multi-organization purchase-request system where conversation is the interface, workflows are visible living graphs, and AI quality is measured — not assumed.
