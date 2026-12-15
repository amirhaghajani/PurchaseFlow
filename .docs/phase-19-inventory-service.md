# Phase 19 — Extract Inventory Service

> **Goal in one sentence:** Catalog/warehouses/stock leave the core for their own service; the core keeps name snapshots on request lines and calls stock through a timeout-guarded port — with a flagged manual-override path when the service is down.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 19. Requires Phases 14 and 18 done.
>
> **Knowledge companion:** background concepts for this phase — sync/async mix on the critical path, snapshot vs reference, timeout-guarded calls, manual-override fallback, stock events, grep-audit — are taught in [`phase-19-inventory-service-knowledge.md`](phase-19-inventory-service-knowledge.md). Read it before wiring the stock-check port and the override path.

---

## 1. Concepts you are learning in this phase

### 1.1 Sync/async mix, deliberately

Unlike notifications (async events only), inventory sits on the **critical path**: the Phase 10 expert stock-check needs an answer *now*. So the core calls a **sync API with timeout** + publishes/consumes stock events for everything else. Different consistency needs → different integration styles.

### 1.2 Snapshot vs reference

Request lines snapshot item names at creation time (history stays readable even if catalog changes), while quantities/checks reference live inventory state through the port. The manual override (`manual_override` flagged) is an explicit, audited degradation — experts count physically when the service is unreachable.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Port-only access (zero core inventory-table access) | Extraction is real, not cosmetic | Core SQL JOINs into inventory tables |
| Timeout + manual override | Work continues, risk is visible | Blocking approvals on inventory outage; silent guesses |
| Stock events published | Phase 14 movements/learned ledger stays consistent across boundary | Movement history trapped in the old module |

---

## 2. Where this phase sits

- **Depends on:** Phase 14 (receive/issue + movements), Phase 18 extraction playbook (ports, drills, degradation).
- **Unlocks:** Phase 22 independent inventory deployment; Phase 23 inventory-fallback drill.
- **Out of scope:** new inventory features (transfers, valuation) — behavior identical, proven by re-running Phase 14's script.

---

## 3. What you will build

1. **Inventory service:** catalog/warehouses/stock + movements behind its own API/events; own compose service.
2. **Core port:** stock-check via sync API with timeout; on failure → manual-override fallback, flagged on the step (`manual_override`).
3. **Snapshots:** request lines store item-name snapshots; core never reads inventory tables (grep-auditable).
4. **Stock events** published for movements/receipts/issues; Phase 14 script re-run unchanged.

---

## 4. UI test (exact script)

1. Run the Phase 14 script via the service (buy → receive → issue → fulfilled) — identical results.
2. Stop the inventory service → expert uses the manual-count path; override flag visible in step history.
3. Restart → counts consistent; normal checks resume.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Core contains zero inventory-table access (port-only; verified by audit/grep).
- [ ] Timeout + override path exercised in UI test; `manual_override` visible in history.
- [ ] Phase 14 script passes unchanged through the service boundary.
- [ ] Close the phase: tick Phase 19 in `README.md`, learning-log paragraph, commit naming Phase 19.

## 6. Comprehension check

<details>
<summary>1. Why sync API here but async events for notifications?</summary>

Stock-check gates a human decision in the moment (needs an answer), notifications don't (can arrive late). Match integration style to the consistency requirement.
</details>

<details>
<summary>2. Why snapshot item names on request lines?</summary>

History must survive catalog edits/deletions. Names are display history; quantities remain live references through the port.
</details>

## 7. Common pitfalls

- **Leftover direct table reads in core:** the audit must find none — port calls only.
- **Unbounded waits on the stock API:** timeout is mandatory; override path must engage, not hang.
- **Silent override:** every manual count is flagged in history — visibility is the safety mechanism.

## 8. Next phase preview — Phase 20

Observability: Prometheus/Grafana/OpenTelemetry as code, routing-economics and Kafka dashboards. See [`phase-20-observability.md`](phase-20-observability.md).
