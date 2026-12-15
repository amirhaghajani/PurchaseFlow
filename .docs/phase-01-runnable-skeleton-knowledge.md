# Phase 1 Knowledge — Clean Code, DDD, Project Structure, Docker & Podman

> **Purpose:** the background knowledge Phase 1 assumes. The *build instructions and UI test* live in [`phase-01-runnable-skeleton.md`](phase-01-runnable-skeleton.md); this file teaches the concepts behind them — clean code, domain-driven design, how this project is structured, and containers from first principles (Docker, Podman, Dockerfile, build, networks, ports, volumes, environment).
>
> Read in order. §1–§3 are about *writing* the code; §4–§9 are about *packaging and running* it; §10–§12 combine both for Phase 1.

---

## 1. Clean code — writing code humans can maintain

**Clean code** means code that another person (including future-you) can read, understand, change, and test without fear. In a learning project it matters extra: every phase builds on the previous one, so messy Phase 1 code taxes all 23 phases.

### 1.1 The core habits

| Habit | Meaning | PurchaseFlow example |
|---|---|---|
| **Names reveal intent** | Variables/functions named for *what/why*, not *how* | `show_org_chart`, `FakeLLMProvider`, `conversation_id` — not `do_thing()`, `x`, `data2` |
| **Small functions, one job each** | A function does one thing, at one level of abstraction | `normalize_text()` only normalizes; it does not also match intents or touch the DB |
| **Single responsibility** | One module/reason to change | The intent *registry* declares patterns; the router *executes* them; neither does the other's job |
| **DRY — don't repeat yourself** | One copy of each piece of knowledge | All actions go through one `ChatRouter` path — never a second direct API call copied into a component |
| **No magic values** | Constants/config get names, never buried literals | Amount thresholds live in the workflow graph; ports/URLs live in env config, not scattered `localhost:8000` strings |
| **Say it in code, not comments** | Comments explain *why*, never restate *what* | `// pinned at submit so republishing cannot change in-flight requests` — good. `// increment i` — delete it |
| **Explicit errors** | Fail loudly with a useful message, never silently | RBAC denial returns "requires org_admin"; backend-down shows an error state, not a blank page |
| **Delete dead code** | Commented-out code and unused branches are removed, not kept "just in case" | Version control remembers everything; the working tree shows only what runs |
| **Boy-scout rule** | Leave each file a little cleaner than you found it | Small renames/refactors are done inside the phase that touches the file, in the same commit |

### 1.2 Quick tests — naming, one job, and single responsibility

Run these questions on your own code before merging. They turn §1.1's habits into yes/no checks.

**Naming test — when you name something, ask:**

1. *If I change the implementation, will this name still be accurate?* If no → it's a "how" name. Rename to the intent: `loop_over_dict` → `resolve_entities`; `string_list` → `pending_approver_names`.
2. *Can a new teammate understand the purpose without reading the body?* If no → it's too vague or too "how". `handle()` and `process_data()` fail this; `approve_current_step()` passes.
3. *Does the name describe a data type or algorithm?* (`list`, `loop`, `string`, `tree`, `mock`) → likely "how". Replace with the domain concept: `mock_person_string` → `fake_person`; `user_tree` → `organization_chart`.

**One job / one level — inside a function:**

- Can I describe what this function does in **one sentence without "and"**? ("normalizes and matches and renders" = three jobs — split it.)
- Do all lines sit at the **same abstraction altitude**? (No `json.dumps(...)` next to `validate_order(...)` — low-level serialization and high-level business rules in one breath means extract a layer.)
- If I see a **comment explaining a block** — extract that block into a named function. The name replaces the comment, and the block becomes reusable and testable.

**SRP — across a module (single responsibility):**

- **Who would ask me to change this file?** If more than one team/concern would → split it. One file, one reason to change.
- Does the module mix **declaring** (data/config) with **executing** (behavior)? → separate them. (In this project: the intent *registry* declares; `ChatRouter` executes.)
- Does it mix **business logic** with **I/O / persistence / formatting**? → separate. Rules in `domain/`, database and provider calls behind ports in `infrastructure/` (§3).
- Would a change to **logging, routing, or DB schema** force edits here? → that's a second reason to change — extract it.

### 1.3 Two traps this project specifically forbids

- **Ad-hoc conditionals instead of a registry.** `if text == "show chart": ... elif ...` scattered through components is the opposite of clean *and* untestable. Phase 3's intent registry exists so each command is declared once, in one place.
- **Hard-coding an external service inside business code.** Calling a concrete LLM SDK inside a route means changing providers rewrites your routes. The provider *port* (§10.2) is the clean-code fix: depend on an interface you define, swap adapters freely.

### 1.4 Clean code ≠ clever code

Short is not the same as clean. Prefer the boring, obvious solution: table-driven patterns over nested `if`s, a named function over a clever one-liner nobody can debug at 2 a.m. If you cannot explain a function in one sentence, it is probably doing two jobs — split it.

---

## 2. Domain-Driven Design (DDD) — modeling the business, not the database

DDD is an approach for complex business systems — exactly what PurchaseFlow is (tenancy, assignments, versioned workflows, approvals). You do not need all of DDD in Phase 1; you need its vocabulary and its folder discipline, because Phase 2 onwards fills those folders with real domain logic.

### 2.1 Strategic DDD (the big decisions)

- **Ubiquitous language.** The business words in conversation, code, and UI must be the *same* words with the *same* meaning. PurchaseFlow's language is fixed in the plan glossary (§1 of `purchaseflow-plan.md`): `Person`, `Assignment`, `Organization`, `OrgUnit`, `Workflow`, `WorkflowVersion`, `WorkflowAssignment`, `PurchaseRequest`, `StepInstance`. If Sara says "assignment", the code, the DB table, and the chat command all mean `(person, organization, unit, roles, title)`.
- **Bounded contexts → modules.** Each context is a self-contained part of the system with its own models and rules: `organizations`, `requests`, `workflow`, `catalog`, `command_engine`, `ai_assistant`, `notifications`, `access`. That is why the backend is a **modular monolith** first: one deployable app, internally split along these context lines, so a context can later be extracted into a service (Phases 18–19 do exactly this) without redrawing every boundary.
- **Core vs supporting.** The core here is `workflow` + `command_engine` + `requests`. Notifications/catalog are supporting — important, but they may lag or degrade (the bell can be down while approvals still work).

### 2.2 Tactical DDD (the small building blocks)

- **Entity** — something with identity that persists and changes over time: `Person`, `PurchaseRequest`, `Organization`. Two requests with identical fields but different ids are still different requests.
- **Value object** — something defined only by its values, no identity: an amount (`Decimal` IRR), an `organization_id`, a role set. Value objects are immutable and validated once (an amount is never negative; currency/threshold rules live in one place).
- **Aggregate / invariants** — a cluster of related objects guarded by rules that must *always* hold. PurchaseFlow invariants (plan §5): every tenant query is scoped to its organization; an actor never approves their own request; a published `WorkflowVersion` never changes (edit = clone to draft = publish new version); a request stays pinned to its version.
- **Domain services / use-cases** — operations that don't belong to one entity: `ChatRouter` routing, stock-check routing, assignment resolution. These live in the `application/` layer (§3) and orchestrate domain objects.

### 2.3 The one Phase 1 rule that matters

**The `domain/` layer imports zero frameworks.** No FastAPI, no SQLAlchemy, no Next.js types inside domain code — pure Python business concepts. Frameworks change often; the domain ("a request's approvers are resolved from assignments in its organization") changes rarely. Keeping domain pure also makes it unit-testable without a database or HTTP server. Phase 1 creates these folders empty on purpose: the *shape* is the lesson, the content arrives in Phase 2+.

---

## 3. How this project is structured (and why)

```text
purchaseflow/
├── README.md                  # the contract (Phase 0)
├── .docs/                      # plan + one guide per phase (+ this knowledge file)
├── .env.example               # committed placeholders ONLY (real .env is gitignored)
├── backend/                   # Python + FastAPI (modular monolith)
│   ├── Dockerfile             # how to build the backend image (§6)
│   └── app/
│       ├── shared/            # errors, clock, money/amount, context port
│       ├── organizations/     # persons, orgs, units, assignments, categories (Phase 2)
│       ├── access/            # accounts/auth (Phase 15)
│       ├── catalog/           # items, warehouses, stock (Phases 2, 10, 14)
│       ├── requests/          # purchase requests (Phase 5)
│       ├── workflow/          # library, versions, assignments, validator, engine (Phases 2, 6, 10, 11)
│       ├── command_engine/    # registry, EN/FA normalization, resolution, RBAC, ChatRouter (Phases 3, 4, 13)
│       ├── ai_assistant/      # LLM provider port + fake/real adapters (Phases 1, 7, 8, 12, 13)
│       └── notifications/     # notifications/reminders (Phase 16)
│       # every module above gets the same four layers:
│       #   domain/  →  application/  →  infrastructure/  →  interfaces/
├── frontend/                  # Next.js two-column, multi-tab chat UI
│   ├── Dockerfile
│   └── src/                   # shell, tab workspace, renderers, command emitters
├── benchmarks/                # golden datasets, runner, measured results (Phase 7)
└── infrastructure/            # compose.yml (Phase 1), later Kafka/Grafana/k6/k8s manifests
```

**Layer responsibilities** (dependencies point *inward* — outer layers know about inner ones, never the reverse):

| Layer | Holds | May import | Never imports |
|---|---|---|---|
| `domain/` | Entities, value objects, invariants, domain rules (pure Python) | other `domain/` code only | FastAPI, SQLAlchemy, HTTP, SDKs |
| `application/` | Use-cases/services orchestrating the domain (`ChatRouter`, approve-request, resolve-assignment) | `domain/` (+ port interfaces) | concrete DB/HTTP/provider implementations |
| `infrastructure/` | Adapters: database repositories, the `FakeLLMProvider`/real LLM adapter, email stub | `application/` ports, frameworks, SDKs | — (this is where frameworks live) |
| `interfaces/` | Thin entry points: HTTP routes (`/api/chat/echo`, `/health`), CLI, serializers | `application/` | `domain/` internals directly (routes call use-cases, not entities) |

A **port** is an interface defined in `application/` (or `domain/`); an **adapter** in `infrastructure/` implements it. The Phase 1 chat echo uses one: port = "produce a structured reply", adapter = `FakeLLMProvider`. Phase 13 adds a real-LLM adapter behind the same port.

Frontend rule to carry from §3: components never call domain endpoints directly. The only backend calls from the browser are the **chat endpoint** and **`/health`** — everything else arrives as a structured answer rendered in a workspace tab.

---

## 4. Docker — images, containers, registries

**Docker** packages an application *and everything it needs* (runtime, libraries, OS userland) into a portable unit, so "works on my machine" stops being a problem.

- **Image** — an immutable, layered snapshot built from a `Dockerfile` (§6). Images are identified by name/tag, e.g. `postgres:16`, `purchaseflow-backend:latest`. The part before `:` is the repository, after is the tag (a version label; `latest` is just a default name, not a guarantee of newest).
- **Container** — a running instance of an image, with its own filesystem layer on top of the image's read-only layers. Anything written outside a volume disappears when the container is removed.
- **Registry** — a server storing images (`postgres`, `redis`, `node` come from public registries). `pull` downloads, `push` uploads (not needed locally in this project).
- **Docker Engine / daemon** — classic Docker runs a background daemon that builds and runs containers; the `docker` CLI talks to it. Compose (below) orchestrates several containers from one YAML file.
- **OCI** — images/containers follow the Open Container Initiative standard, which is why Docker and Podman images are interchangeable.

**Docker Compose** (`docker compose`) reads a `compose.yml` and manages a whole multi-service app with one command: build images, create the network (§8), start services in dependency order, create volumes, publish ports. `up` starts (building if needed), `down` stops and removes containers/network (volumes survive unless `-v`), `ps`/`logs`/`exec` inspect and operate.

## 5. Podman — the same workflow, daemonless and rootless

**Podman** builds and runs OCI containers like Docker, with two structural differences:

- **Daemonless.** There is no background service to start. Each `podman` command forks helpers directly. On Linux nothing to install-start, no `sudo` needed for normal use.
- **Rootless by default.** Containers run as your unprivileged user, not root. Consequences: host ports must be **≥1024** (§8.3) unless you lower `net.ipv4.ip_unprivileged_port_start`; networking uses user-mode helpers (`slirp4netns` for outbound connections).

Other Podman facts used in this project:

- `podman compose` is only a shim that delegates to an external provider (`podman-compose` or `docker-compose`) — Podman does not bundle one. Install once: `pipx install podman-compose`, then `podman compose …` and `podman-compose …` both work on the same `compose.yml`.
- Podman prefers the name **`Containerfile`** but reads `Dockerfile` happily if no `Containerfile` exists. This project keeps `Dockerfile` so both runtimes read the same file.
- Tools expecting a Docker API socket (VS Code, k3d in Phase 22) can use Podman's compatible socket: `systemctl --user start podman.socket`, then `DOCKER_HOST=unix://$XDG_RUNTIME_DIR/podman/podman.sock`.
- Container→host address on Linux is `host.containers.internal` (Docker's name is `host.docker.internal`). This project avoids both by using service names (§8.2).

| Task | Docker | Podman |
|---|---|---|
| Version | `docker --version` | `podman --version` |
| Start all | `docker compose up --build` | `podman compose up --build` / `podman-compose up --build` |
| Status / logs / shell | `docker compose ps` · `logs -f backend` · `exec backend sh` | same with `podman compose` / `podman-compose` |
| Stop / wipe data | `docker compose down` · `down -v` | `podman compose down` · `podman-compose down -v` |
| Build one image | `docker build -t purchaseflow-backend backend/` | `podman build -t purchaseflow-backend backend/` |
| One-off container | `docker run/ps/images/volume ls/rm/rmi` | same verbs with `podman` |

**Project rule:** one `compose.yml`, one `Dockerfile` per service, portable subset only — pick one runtime per machine and use its column consistently.

## 6. Dockerfile — the recipe for an image

A `Dockerfile` is a text recipe: a sequence of instructions, each producing a cached layer. One instruction per line; `#` starts a comment. The **build context** is the directory you point the build at (here: `backend/` or `frontend/`) — only files inside it can be copied in, and `.dockerignore` excludes files from being sent (always exclude `.git`, `node_modules`, and **`.env`** — secrets must never be baked into an image).

### 6.1 The instructions you will use

| Instruction | Meaning |
|---|---|
| `FROM image:tag` | Base layer to start from. Must be first. Pin versions (`python:3.12-slim`), avoid floating `latest` for reproducibility |
| `WORKDIR /app` | Sets the working directory inside the image; later relative paths start here |
| `COPY requirements.txt .` | Copy files from build context into the image |
| `RUN pip install …` | Run a command *during build* (installs dependencies into a layer) |
| `ENV NAME=value` | Set an environment variable baked into the image (runtime config belongs in Compose/`env_file`, not here — §9.3) |
| `EXPOSE 8000` | **Documentation only**: declares the port the app listens on. Publishes nothing by itself (§8.3) |
| `CMD ["uvicorn", …]` | Default command when the container starts (exec form: JSON array, no shell) |
| `ENTRYPOINT` | Fixed prefix command; `CMD` supplies its arguments. Rarely needed here — prefer plain `CMD` |

### 6.2 Illustrative Phase 1 recipes (write your own equivalents)

Backend (`backend/Dockerfile`):

```dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

Frontend (`frontend/Dockerfile`, production-style):

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
EXPOSE 3000
CMD ["npm", "start"]
```

Two details worth burning in:

- **`--host 0.0.0.0`** — bind to *all* interfaces inside the container. `localhost` (127.0.0.1) inside a container means "only reachable from inside this container", so a published port would never reach the app.
- **Copy dependencies before code** (`COPY requirements.txt` + install, *then* `COPY . .`). Each instruction is a cacheable layer: until dependencies change, rebuilds skip the slow install step and only re-copy your code (§7).

### 6.3 Related build hygiene

- **`.dockerignore`** sits next to each `Dockerfile` (e.g. `node_modules/`, `.next/`, `.env*`, `__pycache__/`). Smaller context = faster, safer builds.
- **Multi-stage builds** (build in one image, copy only the artifact into a slim runtime image) shrink final images. Not needed in Phase 1; be aware the term exists for Phase 23 hardening, along with running as a non-root user (`USER` instruction) instead of root.

## 7. Build — turning a Dockerfile into an image

- `docker build -t name:tag context/` reads the `Dockerfile`, executes each instruction, caches unchanged layers, and tags the result. `-t` names the image; without a tag it's a dangling `<none>`.
- `compose up --build` builds service images that have a `build:` section, reusing cache; plain `up` reuses existing images and only starts containers. **Use `--build` after changing a Dockerfile or dependencies**; a plain `up` after code-only changes is fine when code is copied... it is not — code is baked at build time, so source changes also need a rebuild (unless you bind-mount source for development, a later refinement).
- **Cache invalidation:** a layer rebuilds if its instruction or copied files changed — and every layer *after* it rebuilds too. This is why §6.2 copies `requirements.txt`/`package.json` before the full source.
- `--no-cache` forces a full rebuild (debugging stale-cache mysteries). `pull` refreshes base/public images (`postgres`, `redis`, `node`).
- `docker compose build backend` rebuilds just one service. Build errors stop at the failing instruction — read from the bottom of the log up.

Under Podman everything above is identical with `podman build` (and `Containerfile` preferred if present).

## 8. Networks & ports — how containers find each other and you find them

### 8.1 The Compose network

`compose up` creates one private bridge network for the project (e.g. `purchaseflow_default`) and attaches every service to it. Containers on the same network can reach each other directly; containers on *different* projects' networks cannot (isolation by default).

### 8.2 DNS by service name — the single most important rule

Compose runs an internal DNS server. **Inside the network, a service name is its hostname:**

- backend → Postgres: `postgres:5432` · backend → Redis: `redis:6379` · frontend server code → backend: `backend:8000`.

Your **browser is outside every container network**. It cannot resolve `postgres` or `backend`; it only sees ports published on your host (§8.3). Therefore:

| Caller | Target | Address to use |
|---|---|---|
| backend container | Postgres / Redis | `postgres:5432`, `redis:6379` (service names) |
| frontend **server-side** code (if any) | backend | `backend:8000` |
| browser JavaScript | frontend / backend | `localhost:3000`, `localhost:8000` (host-published ports) |
| you, from a terminal | a service | `localhost:<host port>` or `podman compose exec <service> …` |

Baking `localhost` into backend's database URL is the classic Phase 1 bug: inside the container, `localhost` is the backend container itself, so the connection fails mysteriously. (The container→host names `host.containers.internal` / `host.docker.internal` exist for rare host callbacks; service names make them unnecessary here.)

### 8.3 Ports: publish vs expose

- `EXPOSE 8000` (Dockerfile) only *documents* the listening port.
- `"ports": ["8000:8000"]` (Compose) **publishes** it: `host_port:container_port` — traffic to your machine's port 8000 is forwarded into the container's 8000. The two sides need not match: `"3001:3000"` serves the app on host port 3001.
- Project ports: frontend `3000`, backend `8000`, Postgres `5432`, Redis `6379` (later: Kafka `9092`, Prometheus `9090`, Grafana — pick a free host port, e.g. `3001`, since 3000 is the frontend's).
- **Conflicts:** if a host port is taken, startup fails with "address already in use". Fix by changing the *host* side (`"3001:3000"`); container side stays.
- **Rootless Podman:** host ports below 1024 are refused (they are privileged ports). All project ports above satisfy this; Phase 22 ingress on 80/443 is the known exception (map `8080:80` or set `net.ipv4.ip_unprivileged_port_start=0`).

### 8.4 Rootless networking footnote

Rootless containers have no private network namespace of their own; Podman uses user-mode networking (`slirp4netns`) so containers still get outbound internet (for `pull`/ installs) while inbound arrives only via published ports. You rarely touch this directly — know it exists so "why can't my container reach the internet/host?" has an answer.

## 9. Volumes, environment, and startup order

### 9.1 Volumes — data that outlives containers

A container's writable layer dies with the container. **Named volumes** (`pgdata:/var/lib/postgresql/data`) are managed storage that survives `down`, rebuilds, and container replacement. `down -v` deletes them too — that is the "wipe the database" operation, use it deliberately. **Bind mounts** (`./backend:/app`) map a host folder into the container (development convenience; on SELinux systems append `:Z`/`:z` if permission errors appear, and remember `.env`+secrets caution from §6).

### 9.2 `depends_on` is order, not readiness

`depends_on` starts services in order; it does **not** wait until Postgres accepts connections. Options: (a) a `healthcheck` in Compose + `condition: service_healthy` (supported by current `podman-compose`, but keep usage minimal/portable), or (b) the app retries its first connection and `/health` reports real readiness (§10.3). Phase 1: rely on retries + healthchecks only where portable.

```yaml
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U purchaseflow"]
      interval: 5s
      timeout: 3s
      retries: 10
```

### 9.3 Environment — one `.env` to configure Compose, env vars for services

Two related mechanisms: Compose reads `.env` next to `compose.yml` for variable substitution (`${POSTGRES_PASSWORD}`), and each service receives variables via `environment:` or `env_file:`. Flow for this project: you create a real `.env` locally (gitignored) from the committed `.env.example` placeholders → Compose injects e.g. `DATABASE_URL=postgresql://…@postgres:5432/…` into backend (note the service name again). Never bake secrets into a Dockerfile or image layer (§6) — images get pushed around; env is per-machine.

Illustrative service fragment:

```yaml
  backend:
    build: ../backend
    environment:
      DATABASE_URL: postgresql://purchaseflow:${POSTGRES_PASSWORD}@postgres:5432/purchaseflow
      REDIS_URL: redis://redis:6379/0
    ports: ["8000:8000"]
    depends_on: [postgres, redis]
```

## 10. Phase 1 application concepts (recap with the "why")

### 10.1 `/health` — alive vs ready

`GET /health` returns 200 only when the backend can actually serve (Phase 1: process up, dependencies reachable per §9.2). The frontend polls it for the green indicator. Kubernetes readiness probes in Phase 22 reuse exactly this endpoint, so define it honestly from day one: *"ready for traffic"*, not *"process exists"*.

### 10.2 Provider port — dependency inversion in code

`ai_assistant/` defines a port (protocol/interface): *given text (+ context), return a structured reply*. `infrastructure/` hosts adapters: `FakeLLMProvider` now (echoes, zero cost, deterministic), a real LLM adapter in Phase 13. Routes depend on the port. Tests substitute fakes freely. This one habit is both clean code (§1.3) and DDD ports-and-adapters (§3) applied.

### 10.3 Shell invariants built in Phase 1

Right chat always visible; **each tab is one conversation** (own transcript + answers, tabs are UI-only — the backend receives `conversation_id`, never tab state; opening one conversation in two tabs is deferred); nav = command launchers into the current conversation; frontend calls only chat + health; backend stops → error state, never white screen. Full rules: phase-01 guide §1.2.

## 11. Troubleshooting (Phase 1 edition)

| Symptom | Likely cause | Fix |
|---|---|---|
| `looking up compose provider failed` (Podman) | `podman-compose` not installed | `pipx install podman-compose`, verify `podman compose version` |
| `address already in use` on startup | Host port taken by another app/container | Change host side: `"3001:3000"`; or stop the other process |
| Container runs, browser gets connection refused | App bound to `127.0.0.1` inside container, or port not published | `--host 0.0.0.0`; add `ports:` (§8.3) |
| Backend fails to reach Postgres | `localhost` in `DATABASE_URL` | Use service name: `@postgres:5432` (§8.2) |
| Health indicator stays red | Backend crash-loop or dependency down | `podman compose logs backend`; check `ps` health; verify env values |
| Code change not reflected after `up` | Image not rebuilt (code is baked in) | `up --build` (§7) |
| DB empty after `down` + `up` | Expected without volume — or volume wiped by `down -v` | Add named volume for Postgres (§9.1) |
| Permission denied reading bind-mounted files | SELinux relabeling (Fedora/RHEL-likes) | Append `:Z` (private) or `:z` (shared) to the mount |

## 12. Glossary

| Term | One-line meaning |
|---|---|
| Image / container / service | Template / running instance / Compose's definition of one |
| Dockerfile / Containerfile | Build recipe for an image (Podman's preferred name is `Containerfile`) |
| Build context / `.dockerignore` | Files available to the build / files excluded from that context |
| Registry | Server that stores and serves images |
| Compose network | Private network where service names resolve as hostnames |
| Published port | `host:container` mapping making a container reachable from your machine |
| Named volume / bind mount | Managed persistent storage / host folder mapped into a container |
| Port (code) vs port (network) | A provider **interface** (`(application)`) vs a TCP **port number** — same word, different worlds; context tells which |
| Adapter | Concrete implementation of a port (e.g. `FakeLLMProvider`) |
| Clean architecture layers | `domain → application → infrastructure → interfaces`, dependencies pointing inward |
| Bounded context | A module that owns one part of the domain language and rules |
| Ubiquitous language | One shared vocabulary for business, code, DB, and UI |
| Rootless / daemonless | Podman running as your user / with no background daemon |

**Next step:** the hands-on sequence is Session (a) compose + health, then Session (b) chat shell, in [`phase-01-runnable-skeleton.md`](phase-01-runnable-skeleton.md) §3–§4.
