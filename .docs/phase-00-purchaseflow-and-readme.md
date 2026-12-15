# Phase 0 — PurchaseFlow + README

> **Goal in one sentence:** PurchaseFlow starts here as a multi-organization purchase-request system, with `README.md` as the written contract every later phase builds against.
>
> **You should already feel:** the project runs from the UI from Phase 1 onward — Phase 0 has no UI and no code. Its product is *clarity*: after this phase, anyone (including future-you) can state the tenancy model and the command-routing model from the README alone.

---

## 1. Concepts you are learning in this phase

### 1.1 The README is a contract, not marketing

In a learning project the README has three jobs:

1. **Freeze decisions.** Name, tenancy model, workflow model, routing model — once written here, later phases must either follow them or consciously amend them.
2. **Define "done" visibility.** The roadmap checkboxes and benchmark table are updated *by evidence* (a phase finished, a benchmark measured), never by hope.
3. **Teach the architecture before code exists.** The mermaid diagrams in the README are the first version of your system design.

### 1.2 What PurchaseFlow is

PurchaseFlow is an organizational purchase-request system where:

- requests travel through a **versioned approval graph** (that's why the name ends in *Flow*),
- the graph can be **reshaped through chat** (the differentiator),
- many **organizations** share one deployment, each with its own units, warehouses, categories, and assigned workflows.

The name says both halves: *Purchase* (the buy-request domain) + *Flow* (the versioned approval graph). That framing — project title, folder/files, README product description, and roadmap — is the same framing used in every later phase.

### 1.3 The six decisions the README encodes

Each section of the README exists to pin one decision:

| # | Decision | Why it was chosen | What it forbids later |
|---|---|---|---|
| 1 | **Multi-organization tenancy** — every tenant record carries `organization_id`; the UI/chat always has an *active organization* | You asked for multiple organizations in one system | Queries that forget the org scope (cross-org leaks) |
| 2 | **Global Person + Assignments** — one human, many seats `(person, org, unit, roles, title)` | "One person in multiple places" — Sara is IT expert *and* Support warehouse manager | A single `department`/`role` field on the user record |
| 3 | **Workflow library + assignment** — `(organization × category) → one active workflow_version`, pinned at submit | Same flow reusable across orgs; orgs diverge by version; in-flight requests never break when flows change | Mutating a published graph; auto-upgrading orgs on publish |
| 4 | **Deterministic command engine first, LLM last** — BG/FA rule matching → entity resolution → RBAC → confirmation; LLM only proposes unmatched commands | Your requirement: reduce LLM cost, increase speed, keep behavior predictable | UI buttons silently calling APIs; LLM executing anything directly |
| 5 | **Two-column UI, no page navigation, tabbed conversations** — right = chat commands, left = tabbed answers (each tab = one conversation, UI-only; backend sees `conversation_id`, implicit references resolve from that conversation's history); every link/button/form emits a visible typed command | Your requirement: all sections run through the text section; transcript = audit trail; several conversations stay open side by side | Conventional routed pages and invisible API calls from components; backend depending on which UI tab is active |
| 6 | **AI flow-editing is proposal-only** — parse → validate/policy-check → diff preview → confirm → new published version | Changing approval rules is a governance operation, not a chat side-effect | Direct graph mutation from chat; unversioned flow changes |

If you understand this table, you understand Phase 0. Everything else is typing.

---

## 2. Starting point

PurchaseFlow starts docs-only, in `C:\p\purchase_flow`:

```text
purchase_flow/
├── README.md     (PurchaseFlow contract)
└── .docs/
    ├── purchaseflow-plan.md            (master plan)
    └── phase-NN-*.md                   (per-phase teaching guides, Phase 0–23)
```

No code exists yet — correct for Phase 0. The deliverable of this phase is the PurchaseFlow contract itself: `README.md` (public contract) plus `.docs/purchaseflow-plan.md` (step-by-step plan), both under stable, human-readable names in `.docs/`.

## 3. Step-by-step: how to do this phase, and how to verify it

### Step 1 — Write README.md as the PurchaseFlow contract

`README.md` is the PurchaseFlow contract: multi-organization purchase requests, the command-engine model, and the phase roadmap. Open the current `README.md` and walk its sections with this map (this is your guided tour — read it in VS Code with the preview open, `Ctrl+Shift+V`):

| README section | What to notice | Later phase that updates it |
|---|---|---|
| Title + tagline + intro | Name, audience (organizations), one-paragraph definition | — (stable) |
| The two-column rule | Right chat / left answers; *no page navigation*; example "what items did I approve this week?" | Phase 1 builds the shell |
| Key idea 1 — Multi-organization | `organization_id` on every tenant record, active-org context | Phase 2 |
| Key idea 2 — One person, many places | Assignment entity carries roles/title; chart repeats a person per assignment | Phase 2 |
| Key idea 3 — Workflow library + assignment | `(org × category) → active version`; pinned at submit; publish ≠ reassign | Phases 6, 10, 11 |
| Key idea 4 — Deterministic first, LLM last | Routing mermaid: rule → entity resolution → RBAC → confirm; EN/FA examples table | Phases 3, 4, 13 |
| Key idea 5 — Safe AI flow editing | Proposal → validate → diff → confirm → new version | Phases 11, 12 |
| Key idea 6 — Deterministic money-path | Stock/thresholds/routing computed by backend, never the LLM | Phases 6, 10, 14 |
| Default seeded flow (mermaid) | Manager → category triage → stock check → issue *or* buy → CTO over threshold | Phase 10 seeds v2 |
| Architecture evolution | Monolith → outbox/Kafka → services → Grafana/k6 → Kubernetes | Phases 17–23 |
| Roadmap checkboxes | Phase 0 checked; all others unchecked — honesty by design | Every phase end |
| Quick start | Explicitly *available after Phase 1* — no fake instructions | Phase 1 |
| Benchmarks | Suites listed; **"No benchmark results yet"** — measured numbers only, later | Phase 7+ |

Notice what is *absent*: no promised benchmark numbers, no `docker compose up` / `podman compose up` instructions before any container runtime exists. A README that overclaims poisons every later phase.


### Step 2 — Hands-on exercise (do this yourself to learn markdown tables)

1. Open `README.md` in VS Code side-by-side with preview (`Ctrl+Shift+V`).
2. In the *Example commands* table, add one more Persian row of your own (e.g. for `switch_org`) following the existing row format: ``| Intent | `command` | «فارسی» |``.
3. Refresh the preview: headings, table, and both mermaid diagrams must render. (VS Code renders mermaid with its built-in Markdown support; GitHub always does. If a diagram shows raw text, check that the closing ``` fence exists — the most common beginner markdown bug.)

### Step 3 — Optional but recommended: start version control now

This folder is **not** yet a git repository. Phase 0 is the perfect moment for a clean first commit (before any code exists, the diff stays trivial):

```powershell
git -C C:\p\purchase_flow init
git -C C:\p\purchase_flow add README.md .docs
git -C C:\p\purchase_flow commit -m "docs: PurchaseFlow README (Phase 0)"
git -C C:\p\purchase_flow status
```

Expected: working tree clean after commit. From now on, every phase ends with a commit whose message names the phase — your learning log (`git log --oneline`) and the README checkboxes will tell the same story.

> Not asked to commit yet? Skip this step consciously, not accidentally — decide now.

---

## 4. Files in Phase 0

| File | Role |
|---|---|
| `README.md` | PurchaseFlow contract (§3 map above) |
| `.docs/purchaseflow-plan.md` | Master plan (step-by-step phases) |
| `.docs/phase-00-purchaseflow-and-readme.md` | This guide |

No code files exist yet — correct for Phase 0. If you find yourself creating `backend/` in this phase, stop: that scope belongs to Phase 1.

## 5. Verification checklist (the plan's "done-when")

- [x] `README.md` presents PurchaseFlow (multi-organization purchase requests) throughout (Step 2).
- [x] README renders in preview: headings, example-commands table, both mermaid diagrams.
- [x] A fresh reader can answer, from the README alone: *"How is data scoped per organization?"* and *"When is the LLM called — and when is it never called?"*
- [x] Roadmap in README shows Phase 0 checked, Phases 1–23 unchecked.
- [x] Benchmarks section claims no results.
- [x] Links to `.docs/purchaseflow-plan.md` and this guide resolve.

## 6. Comprehension check (answer aloud; expand only after trying)

<details>
<summary>1. Why is Person separate from Assignment — why not just a department + role field on the user?</summary>

Because one human holds several seats (org × unit × roles × title) simultaneously, and the chart/approvals must resolve *which seat* a person acts from. A single field can hold only one seat; Assignment is an entity because it carries its own data (title, primary flag, roles).
</details>

<details>
<summary>2. Why pin the workflow **version** on the request instead of pointing at the workflow?</summary>

Workflows get published as new versions over months-long request lifetimes. Pinning the version guarantees a request finishes under the rules it started with, even if its org is reassigned to a newer version mid-flight.
</summary>

<details>
<summary>3. A nav button is clicked. Trace exactly what happens.</summary>

Button emits a typed command (e.g. `show_org_chart`) into the right-side chat (tagged with that tab's `conversation_id`) → `ChatRouter` rule-matches it (no LLM) → entities resolve explicit → this conversation's history → active org → RBAC read check → answer component renders in that conversation's left workspace. The transcript shows the command and its `rule · no LLM` chip.
</details>

<details>
<summary>4. Why does the README say "No benchmark results yet" instead of impressive-looking numbers?</summary>

Because benchmarks only have value when measured. Publishing invented numbers would destroy the credibility of every real result added in Phase 7+.
</details>

## 7. Common pitfalls

- **Writing the README as marketing copy** instead of a contract: keep every section mapped to a plan decision (§1.3), and run the Step 2 check.
- **Checking roadmap boxes early** ("Phase 1 almost done"). The checkbox flips only when the phase's UI test passes.
- **Mermaid fence errors**: nested diagrams need correct closing fences (Step 3 exercise teaches this).

## 8. Next phase preview — Phase 1

Runnable skeleton: Docker Compose / Podman Compose (Postgres, Redis, backend, frontend), a health endpoint proven in the UI, the fixed two-column shell (right chat with a *fake* echo provider behind an interface, left workspace placeholder), and nav items already behaving as command launchers. Check your tooling now — either runtime is fine, you only need one of the two:

```powershell
docker --version        # Docker column
podman --version        # Podman column (Linux: also `podman compose version` once a provider is installed, see Phase 1 §3)
code --version
```

If both are missing, install one before starting Phase 1's guide (`.docs/phase-01-runnable-skeleton.md`): Docker Desktop (Windows/macOS) or Podman + `podman-compose` (any platform, daemonless/rootless on Linux — no Docker Desktop required).
