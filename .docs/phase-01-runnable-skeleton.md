# Phase 1 — Runnable Skeleton (Compose + Health + Chat Shell, Fake Echo)

> **Goal in one sentence:** One command (`docker compose up --build` **or** `podman compose up --build` / `podman-compose up --build`) starts Postgres, Redis, backend, and frontend — and the fixed two-column chat shell proves the UI can talk to the backend through a fake AI provider port.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 1. Requires Phase 0 done. Master plan: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md).
>
> **Knowledge companion:** background concepts for this phase — clean code, domain-driven design, project structure, Docker/Podman, Dockerfile, build, networks, ports, volumes, troubleshooting — are taught in [`phase-01-runnable-skeleton-knowledge.md`](phase-01-runnable-skeleton-knowledge.md). Read it before Session (a).

---

## 1. Concepts you are learning in this phase

### 1.1 Dependency inversion before real AI

The chat shell must not call a real LLM in this phase. It calls a **provider port** (an interface) whose first adapter is `FakeLLMProvider` (echo). Later phases swap the adapter (real LLM in Phase 13) without touching the shell or routing pipeline.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Provider port + fake adapter | The UI/route contract is proven before any model exists | Hard-coding an SDK/model call inside a route or component |
| Compose DNS + env | Services find each other by service name; secrets live in `.env`, never committed | `localhost` URLs baked into containers; secrets in git |

### 1.2 The fixed two-column shell

Right column = chat (transcript + input, always visible). Left column = **tabbed** answer workspace where **each tab is one conversation**: a tab strip plus one panel per conversation tab, exactly one tab visible at a time (switching tabs is pure UI state — the backend never sees tabs, only `conversation_id`). Clicking **New tab** starts a fresh conversation (own transcript + answers); using an existing tab continues its conversation. Top nav items (Organization Chart, Requests, Inbox, Flow, Benchmarks) are **command launchers only**: clicking one posts that section's typed command into the *current* conversation's chat. Opening/switching/closing tabs emits no command and makes no backend call. (Opening the same conversation in two tabs and a history list are deferred; implicit-reference resolution from conversation history lands in Phase 3 — this phase builds the tab strip, per-tab conversation state, and sends `conversation_id` with each chat message, with the fake echo ignoring it.) This rule is global for every later phase.

---

## 2. Where this phase sits

- **Depends on:** Phase 0 (README contract, module layout in plan §3).
- **Unlocks:** every later phase — nothing is UI-testable until this skeleton boots.
- **Out of scope:** real answers, real organizations, real LLM. Nav clicks echo via the fake provider until Phase 3 gives them real read commands.

Planned layout (plan §3): `backend/app/` (modular monolith, clean layers per module), `frontend/src/` (two-column shell), `infrastructure/` (compose — one `compose.yml` run by Docker Compose **or** Podman Compose), `.env.example` at repo root.

---

## 3. What you will build

Split point (keep each part ≤ one focused session): **(a)** compose + health first, **(b)** chat shell second.

1. **Compose stack:** `postgres`, `redis`, `backend`, `frontend` services; backend exposes `/health`; frontend shows a health indicator. The same file must run under both runtimes — keep it to the portable subset (services, ports ≥1024, volumes, environment, healthcheck) and avoid Docker-only extras.
2. **Backend skeleton:** Python + FastAPI app with clean-architecture layering (`domain/ → application/ → infrastructure/ → interfaces/`) ready for modules, even if most modules are empty this phase.
3. **Chat echo path:** frontend posts to `/api/chat/echo`; backend routes through the provider port to `FakeLLMProvider`, which returns a structured echo reply.
4. **Two-column shell:** right chat (transcript + input), left **tabbed** workspace (**each tab = one conversation**: tab strip, empty-state placeholder tab, per-tab transcript/answer state; every chat request carries that tab's `conversation_id` for Phase 3 to consume — tab identity itself never leaves the frontend), header placeholders for “Act as person” and active organization (wired in Phases 2–3).
5. **Nav launchers:** each top-nav item posts its typed command into the chat (fake echo this phase) — no page navigation, no direct domain calls.
6. **Failure state:** with the backend stopped, the UI shows an error state — never a white screen.

### Container runtime: Docker or Podman (both supported)

Pick **one** runtime per machine and use its column consistently; the `compose.yml`, `Dockerfile`(s), and service names are identical either way.

| Task | Docker | Podman |
|---|---|---|
| Version check | `docker --version` | `podman --version` |
| Cold start | `docker compose up --build` | `podman compose up --build` *(needs provider, below)* or `podman-compose up --build` |
| List containers | `docker compose ps` | `podman compose ps` / `podman-compose ps` |
| Logs | `docker compose logs -f backend` | `podman compose logs -f backend` |
| Shell in a service | `docker compose exec backend sh` | `podman compose exec backend sh` |
| Stop / wipe data | `docker compose down` / `down -v` | `podman compose down` / `podman-compose down -v` |
| Build one image | `docker build -t purchaseflow-backend backend/` | `podman build -t purchaseflow-backend backend/` (reads `Containerfile` if present, else `Dockerfile`) |
| Ad-hoc container | `docker run`, `docker ps`, `docker images`, `docker volume ls`, `docker rm`/`rmi` | same verbs with `podman` |

**Podman setup (one-time, Linux):** Podman is daemonless and rootless — there is no service to start and no `sudo`. But `podman compose` is only a shim that delegates to an external provider which is **not** bundled; without one it fails with `looking up compose provider failed`. Install it once, then any spelling works:

```bash
pipx install podman-compose     # preferred; provides `podman-compose` and registers as the `podman compose` provider
# or: pip install --user podman-compose
podman compose version          # verify before Phase 1
```

Port rule for rootless Podman: host ports must be ≥1024 unless `net.ipv4.ip_unprivileged_port_start=0` is set. This stack is fine as planned (frontend 3000, backend 8000, Postgres 5432, Redis 6379, later Prometheus 9090 / Grafana 3000 / Kafka 9092) — only Phase 22 ingress on host 80/443 needs care (map `8080:80` or raise the sysctl).

Two further Linux notes: (1) containers reach the host at `host.containers.internal`, not Docker's `host.docker.internal` — don't bake either into service-to-service URLs (use Compose service names; see §7). (2) Tools that expect a Docker socket (VS Code, k3d in Phase 22) can use Podman's compatible socket: `systemctl --user start podman.socket`, then `export DOCKER_HOST=unix://$XDG_RUNTIME_DIR/podman/podman.sock`. Do **not** blindly `alias docker=podman` as a substitute for learning the column above — Compose invocations differ (`docker compose` vs `podman compose`).

---

## 4. UI test (exact script)

1. Cold start: `docker compose up --build` **or** `podman compose up --build` → health indicator green.
2. Type any text in the right chat → structured echo reply appears in *this* conversation's transcript.
3. Click a nav item (e.g. Organization Chart) → its typed command appears in the current conversation's chat; fake answer renders on the left of that same tab. Click **New tab** → fresh conversation (empty transcript). Type in the new tab, then click the first tab's header → its transcript and answer are exactly as left (switching tabs made no backend call and sent no command).
4. Stop the backend → UI shows an error state, not a blank page.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Clean-clone one-command startup works; only `.env.example` is committed (no real `.env`).
- [ ] `/health` is green from a cold `docker compose up --build` **or** `podman compose up --build` / `podman-compose up --build`.
- [ ] Chat echo returns a structured reply through the provider port (no real LLM call anywhere).
- [ ] Left workspace is tabbed by conversation: each tab keeps its own transcript/answers, exactly one tab visible, chat requests carry `conversation_id` only (no tab state sent to the backend, no command emitted by tab open/switch/close).
- [ ] Backend-down state is an error message, not a white screen.
- [ ] Close the phase: tick Phase 1 in `README.md` roadmap only after the UI test passes, add a learning-log paragraph, commit naming Phase 1.

## 6. Comprehension check

<details>
<summary>1. Why a fake provider port in Phase 1 instead of wiring a real model now?</summary>

The port freezes the contract (request → structured proposal/reply) before model choice, cost, and failure modes exist. Phase 13 swaps the adapter; the shell, router, and tests keep working.
</details>

<details>
<summary>2. Why do nav items post commands instead of navigating?</summary>

The transcript becomes a complete audit trail and every action reuses one execution path (`ChatRouter`). There are no invisible API calls from components.
</details>

## 7. Common pitfalls

- **Baking `localhost` into service config:** containers must use Compose service names; localhost only works from the host browser. (This also avoids the `host.docker.internal` vs `host.containers.internal` difference between Docker and Podman on Linux.)
- **Docker-only Compose features:** if a feature works under Docker Compose but not `podman-compose`, it breaks the other runtime — keep `compose.yml` portable (see the runtime table in §3).
- **Committing a real `.env`:** commit `.env.example` with placeholders only.
- **Building routed pages now:** the shell is two columns and command launchers — page navigation is forbidden by the Phase 0 contract.

## 8. Next phase preview — Phase 2

Multi-org foundation: organizations, units, persons, assignments, ORM, seeded data, and the organization chart rendered in the left workspace. See [`phase-02-multi-org-foundation.md`](phase-02-multi-org-foundation.md).
