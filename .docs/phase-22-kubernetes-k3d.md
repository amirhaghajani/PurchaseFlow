# Phase 22 — Kubernetes (k3d): Same Containers, Declarative

> **Goal in one sentence:** The exact Compose containers run on a local k3d cluster via manifests — Deployments/Services/Ingress, ConfigMaps/Secrets, readiness-tied probes — and the golden path works through ingress with safe rollout/undo.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 22 and §6 Q6. Requires Phase 21 done. Cloud is out of scope; Postgres/Kafka stay external for now (explicit boundary).
>
> **Knowledge companion:** background concepts for this phase — declarative desired state and reconciliation, Deployment/Service/Ingress/ConfigMap/Secret, readiness vs liveness probes tied to `/health`, requests/limits, rollout/undo, k3d local cluster and its Docker-API caveat — are taught in [`phase-22-kubernetes-k3d-knowledge.md`](phase-22-kubernetes-k3d-knowledge.md). Read it before writing the manifests and the runbook.

---

## 1. Concepts you are learning in this phase

### 1.1 Declarative desired state

You declare *what* should run (replicas, images, resources, probes); the control plane converges reality to it. Rollout/undo become operations on declared state, not hand-run container commands.

### 1.2 Probes tied to readiness semantics

`/health` (Phase 1) becomes readiness: a pod receives traffic only when truly ready. Config splits into ConfigMaps (non-secret) and Secrets (credentials) — never baked into images.

```mermaid
flowchart LR
  U[Browser] --> IN[Ingress]
  IN --> FE[frontend]
  IN --> CORE[core API]
  CORE --> INV[inventory svc]
  CORE --> NOTIF[notifications svc]
  CORE --> W[worker]
  CORE -.-> DB[(Postgres/Kafka<br/>external for now)]
```

---

## 2. Where this phase sits

- **Depends on:** Phases 17–19 services (separate containers to deploy), Phase 20 health/metrics semantics, Phase 21 resource baselines.
- **Unlocks:** Phase 23 scaling drills + HPA.
- **Out of scope:** cloud providers, Postgres/Kafka operators (stretch backlog), multi-cluster.

Split point: **core + frontend first, then the rest** (inventory, notifications, worker).

The runbook is a deliverable: a clean k3d must reproduce the demo from the runbook alone.

---

## 3. What you will build

1. **Manifests** for frontend, core, inventory, notifications, worker: Deployments, Services, Ingress, resource limits/requests.
2. **ConfigMaps/Secrets** split from the Phase 1 `.env` heritage; probes wired to Phase 20 readiness.
3. **Explicit boundary:** Postgres/Kafka external for now, documented as such.
4. **Deploy/rollback runbook:** commands + verification per step, written so a fresh reader succeeds unaided.

---

## 4. UI test (exact script) — golden path via ingress

1. Login → chat add person → create request → approvals → issue → notification — all through ingress on k3d.
2. Rollout restart → pods recycle cleanly, flows unaffected.
3. Rollout undo → previous version restored, golden path still green.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Clean k3d reproduces the demo from the runbook alone (fresh-cluster test).
- [ ] Readiness gates traffic (unready pods receive none); limits set per workload.
- [ ] No secrets in manifests/images beyond Secret objects; external DB/Kafka boundary documented.
- [ ] Close the phase: tick Phase 22 in `README.md`, learning-log paragraph, commit naming Phase 22.

## 6. Comprehension check

<details>
<summary>1. What changes from Compose to Kubernetes — and what must not?</summary>

Placement/scaling/rollout mechanics change; the containers, contracts, and golden-path behavior must not. Same images is the discipline.
</details>

<details>
<summary>2. Why probes tied to the Phase 1 `/health`?</summary>

Readiness semantics were designed at the skeleton; Kubernetes consumption is why “health” had to mean *ready for traffic*, not just *process up*.
</details>

## 7. Common pitfalls

- **Baking env/secrets into images:** ConfigMaps/Secrets only.
- **Assuming k3d works the same on Podman:** it does not — k3d drives the Docker API by default. Docker is the expected runtime for this phase. Podman can be pointed at via its compatible socket (`systemctl --user start podman.socket`, `DOCKER_HOST=unix://$XDG_RUNTIME_DIR/podman/podman.sock`, then `k3d cluster create ...`), but rootless Podman + k3d is flaky (privileged/port/overlayfs issues) — if it fights you, use Docker for Phase 22 only, or `podman kube play` / kind-with-Podman as the alternative local-Kubernetes path. Images built with either runtime are OCI-identical either way.
- **Deploying everything at once:** follow the split — core+frontend green before adding services.
- **Runbook as tribal knowledge:** if a fresh cluster can't be built from the document, the phase isn't done.

## 8. Next phase preview — Phase 23

Scaling drills + hardening: HPA on the measured bottleneck, pod-kill drills, security checklist. See [`phase-23-scaling-hardening.md`](phase-23-scaling-hardening.md).
