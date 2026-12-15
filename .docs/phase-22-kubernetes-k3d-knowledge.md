# Phase 22 Knowledge — Kubernetes Declarative Model, Workloads, Probes, Rollouts, k3d

> **Purpose:** the background knowledge Phase 22 assumes. The *build instructions and UI test* live in [`phase-22-kubernetes-k3d.md`](phase-22-kubernetes-k3d.md); this file teaches the concepts behind them — desired-state reconciliation, Deployment/Service/Ingress/ConfigMap/Secret, readiness vs liveness probes tied to Phase 1 `/health`, resource requests/limits, rollout/undo, and the local k3d cluster (with its container-runtime caveat).
>
> Prerequisites: previous phase knowledge in [`phase-21-k6-baselines-knowledge.md`](phase-21-k6-baselines-knowledge.md) (measured resource baselines), plus Phase 1 knowledge (§4–§10: OCI images, `/health` semantics). Read in order.

---

## 1. Declarative model — you state the desire, a controller converges reality

Compose (Phase 1 knowledge §4) is imperative-ish: `up` starts things now. Kubernetes is **declarative**:

> **Desired state** — what *should* exist (3 replicas of backend image X, with these limits), written in manifests.
> **Reconciliation** — controllers endlessly compare desired vs actual and act to close the gap (a pod dies → controller starts a replacement; you kill yours by hand → it comes back).

```mermaid
flowchart LR
  M[Manifests: desired state] --> API[Kubernetes API / control plane]
  API --> C{Controllers reconcile}
  C -->|actual ≠ desired| P[(Pods: frontend · core · inventory<br/>notifications · worker)]
  P -.->|status reported back| C
  DB[(Postgres / Kafka<br/>external for now — §8)] -.-> P
```

Consequences worth internalizing: rollout/undo become operations on declared state (§5), “I restarted it by hand” is undone by the controller, and a runbook can recreate the whole system from files (§9) — which is this phase's done-when.

## 2. The core objects — Deployment, Service, Ingress, ConfigMap, Secret

| Object | One-line meaning | PurchaseFlow use |
|---|---|---|
| **Pod** | Smallest deployable unit; one container (mostly) running on a node here | One running core/notification/inventory instance |
| **Deployment** | Declares replica count + image + update strategy for pods; its controller keeps them running | `frontend`, `core`, `inventory`, `notifications`, `worker` (guide §3) |
| **Service** | Stable network identity + load-spreading endpoint in front of pods (pods are ephemeral, IPs change) | Core reaches inventory at a fixed DNS name; browser reaches frontend via its Service |
| **Ingress** | HTTP routing rules into the cluster (host/path → Service) | The golden path enters here: login → chat → … (guide §4) |
| **ConfigMap** | Non-secret configuration as data | Non-secret env/config split from Phase 1 `.env` heritage (§6) |
| **Secret** | Credential configuration, handled separately | DB passwords, JWT signing material — never in images (§6) |

Mnemonic: **Deployment** says *how many/what*, **Service** says *how to reach them*, **Ingress** says *who from outside may enter and where*, **ConfigMap/Secret** say *with what settings/credentials*. Namespaces (logical partitions) exist too; a single local namespace suffices here.

## 3. Probes — readiness vs liveness, tied to Phase 1 `/health`

Phase 1 knowledge (§10.1) defined `/health` as *“ready for traffic”*, not “process exists” — this phase is why. Kubernetes consumes that honesty through **probes** (periodic checks by the kubelet):

| Probe | Question | Effect of failure | PurchaseFlow mapping |
|---|---|---|---|
| **Readiness** | Can this pod serve traffic *now*? | Pod removed from its Service's endpoints; **no traffic** | `/health`-style readiness: process up **and** dependencies reachable (DB/Kafka as applicable) |
| **Liveness** | Is the process stuck/deadlocked? | Pod **restarted** | A cheaper “process responsive” check; failing liveness ≠ failing readiness |
| Startup (brief) | Has a slow-starting container ever become ready? | Delays the other probes | Only if a service boots slowly (none expected here) |

Key distinctions:

- **Readiness gates traffic** (guide §5: “unready pods receive none”) — this is what makes rollouts safe (§5): new pods serve nothing until ready.
- **Liveness restarts** — using readiness-as-liveness would restart pods for a mere downstream blip (e.g. Kafka briefly unreachable) instead of just pausing their traffic. Tie liveness to process health, readiness to `/health`.
- **Degraded-mode nuance**: the notification service (§Phase-18) can be *not-ready for traffic* while core stays ready — probes are precisely how “bell degraded, flows continue” is enforced per-service in the cluster.

## 4. Resource requests/limits — promises and ceilings

Each container declares:

| Field | Meaning | Failure mode it prevents/causes |
|---|---|---|
| **Requests** | Scheduling promise: “reserve at least this CPU/memory” — the scheduler places the pod where the promise fits | Under-requesting oversubscribes a node; sizing comes from Phase 21 baselines |
| **Limits** | Hard ceiling: CPU throttling beyond it; memory beyond it → pod killed (OOMKill) | Noisy-neighbor protection; too-low memory limit = surprise restarts blamed on “bugs” |

Set both per workload (guide §5), from measured baselines — not from folklore (the Phase 21/23 evidence rule). Requests are what Phase 23's HPA math and node packing read.

## 5. Rollout and undo — changing declared state safely

Applying a new manifest to a Deployment triggers a **rolling update**: new-version pods start, pass readiness (§3), receive traffic; old pods drain and stop. Concepts:

- **Readiness-gated surge** — replacement capacity comes up *before* old pods leave, so the Service always has ready endpoints. (Strategy knobs like `maxUnavailable`/`maxSurge` tune how aggressive this is; defaults are safe.)
- **Rollout restart** — `kubectl rollout restart` recycles pods with the *same* image: the guide's UI test step 2 proves pods recycle cleanly and flows are unaffected (statelessness paying off — preview of Phase 23).
- **Rollout undo** — `kubectl rollout undo` returns the Deployment to the previous desired state. Deploying a bad image is thus a *declaration edit*, fixed by another declaration edit — not a rescue operation. UI test step 3 proves the golden path stays green after undo.

## 6. Config split — ConfigMaps and Secrets, never baked images

Phase 1 knowledge (§6, §9.3) forbade secrets in Dockerfiles/images (images travel; env is per-machine). Kubernetes institutionalizes it:

- **ConfigMap**: non-secret settings (URLs, timeouts, feature flags like LLM-fallback enable/disable from Phase 20).
- **Secret**: credentials (database password, JWT key). Manifests reference them; values live only in Secret objects (guide §5), and images stay credential-free.
- Same OCI image runs everywhere; only the ConfigMap/Secret wiring differs per environment — the direct heir of Compose `environment:`/`env_file:` (§9.3 Phase 1 knowledge).

## 7. k3d local cluster — and the container-runtime caveat

**k3d** runs a lightweight Kubernetes (k3s) inside Docker containers on your machine: one command creates a real cluster for learning. The manifests you write are ordinary Kubernetes YAML — nothing k3d-specific — which is the point (plan §6 Q6: local k3d, plain manifests, cloud out of scope).

> **Runtime caveat (know before you start):** k3d drives the **Docker API** by default. Pointing it at Podman's compatible socket (`systemctl --user start podman.socket`, then `DOCKER_HOST=unix://$XDG_RUNTIME_DIR/podman/podman.sock`, then `k3d cluster create …`) is possible but **flaky rootless** (privileged/port/overlayfs issues). **Docker is the expected runtime for this phase.** Alternatives if Docker is unavailable: `podman kube play` (Podman's own Kubernetes-mode runner) or kind-with-Podman. Either way the *images* are OCI-identical (Phase 1 knowledge §4) — the same containers Compose built, now under Kubernetes control.
>
> **Split discipline (guide §2):** core + frontend green first, then inventory/notifications/worker. Deploying everything at once is a listed pitfall.

## 8. The external boundary — Postgres/Kafka stay outside, explicitly

Phase 22 does **not** move stateful infrastructure into the cluster: **Postgres and Kafka remain external** (existing Compose services/host endpoints), documented as an explicit boundary (guide §3). Core/inventory/notification pods reach them via configured endpoints (ConfigMap/Secret, §6) — container-network DNS names from Compose (§8.2 Phase 1 knowledge) do not exist inside the cluster, so addresses are deliberate config, not assumptions. Operator-managed Postgres/Kafka on Kubernetes is stretch backlog (plan §4), not this phase.

```mermaid
flowchart LR
  U[Browser] --> IN[Ingress]
  IN --> FE[frontend Service]
  IN --> CORE[core Service]
  CORE --> INV[inventory svc]
  CORE --> NOTIF[notifications svc]
  CORE --> W[worker]
  INV -.-> EXT[(Postgres · Kafka<br/>external for now)]
  CORE -.-> EXT
  NOTIF -.-> EXT
```

### 8.1 When the external boundary is down, readiness must say so

§3's rule (“readiness = truly ready”) applies to the boundary too:

- If the core's readiness check includes “Postgres reachable”, a Postgres outage makes
  core pods **unready** — the Service stops routing to them instead of black-holing requests.
- That is *correct but loud*: one external failure can empty every endpoint. Write the
  trade-off in the runbook (deep readiness vs shallow liveness, §3 table) rather than
  discovering it during the Phase 23 core-kill drill.
- Notification readiness is the deliberate exception pattern (Phase 18 §6): bell-down must
  **not** empty core's endpoints — degradation is per-service, by design.

## 9. Pitfalls expanded

- **Baking env/secrets into images** → credentials travel with every image push and leak. Fix: ConfigMaps/Secrets only (§6).
- **Readiness = liveness (same deep check)** → downstream blip restarts pods in a loop. Fix: liveness shallow, readiness = `/health` semantics (§3).
- **No resource limits** → one workload starves the node; OOM kills look like application bugs. Fix: requests+limits from Phase 21 numbers (§4).
- **Deploying everything at once** → failures have six suspects. Fix: core+frontend first (§7).
- **Assuming k3d ≡ Podman** → flaky rootless fights burn the session. Fix: Docker expected; alternatives in §7.
- **Forgetting the external boundary** → pods configured with Compose DNS names (`postgres:5432`) resolve nowhere. Fix: deliberate endpoints (§8).
- **Runbook as tribal knowledge** → clean-cluster reproduction fails. Fix: runbook-alone test is the done-when (§1).
- **Hand-managed pods (`kubectl run` one-offs)** → reconciliation has nothing to converge; drift is forever. Fix: everything under Deployments (§1–§2).

## 10. Glossary

| Term | One-line meaning |
|---|---|
| Declarative / desired state | Files state *what should run*; controllers converge reality to it |
| Reconciliation | Control loop comparing desired vs actual and closing the gap |
| Pod | Smallest deployable unit; one (mostly) container on a node |
| Deployment | Replica count + image + update strategy, kept running by its controller |
| Service | Stable DNS/load-spread identity in front of ephemeral pods |
| Ingress | External HTTP entry routing into Services |
| ConfigMap / Secret | Non-secret config / credential config, injected — never in images |
| Readiness probe | Failing ⇒ pod gets **no traffic** (Phase 1 `/health` semantics) |
| Liveness probe | Failing ⇒ pod is **restarted** (process-health check) |
| Requests / limits | Reserved minimum (scheduling) / hard ceiling (throttle or OOMKill) |
| Rollout / undo | Readiness-gated version swap / return to previous declared state |
| k3d | Local k3s Kubernetes-in-Docker for learning; Docker API expected |
| OCI image | The portable container image — identical under Compose and Kubernetes |
| External boundary | Postgres/Kafka deliberately outside the cluster for this phase |

**Next step:** write the manifests (core+frontend first), wire ConfigMaps/Secrets and probes, document the external boundary, and run the golden path + rollout/undo script through ingress in [`phase-22-kubernetes-k3d.md`](phase-22-kubernetes-k3d.md) §3–§5.
