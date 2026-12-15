# Phase 7 — Benchmark Harness + `command_routing` Suite + Fake-Provider Intelligence

> **Goal in one sentence:** AI-adjacent quality becomes a number — a versioned golden-dataset runner scores command routing (EN/FA), extraction, classification, and flow-edit shapes, and the Benchmarks workspace renders the results.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 7. Requires Phases 3–4 (routing + fixtures) and Phase 6 done.
>
> **Knowledge companion:** background concepts for this phase — golden JSONL datasets and versioning, runner design (`--suite`, `--provider fake|real|rules`), metrics (intent accuracy EN/FA separately, slot accuracy, rule-hit, misroute, simulated LLM-fallback, latency percentiles), fake-provider intelligence, telemetry→dataset flywheel, honest measured results only — are taught in [`phase-07-benchmark-harness-knowledge.md`](phase-07-benchmark-harness-knowledge.md). Read it before seeding suites and writing the runner.

---

## 1. Concepts you are learning in this phase

### 1.1 Benchmarks as regression suites

Golden datasets (versioned JSONL) + a runner (`--suite <name> --provider fake|real|rules`) → timestamped results JSON with dataset version, source, and metrics. Breaking a normalization rule must visibly drop FA routing accuracy — benchmarks are tests you can watch fail.

### 1.2 Telemetry → dataset flywheel

Phase 3 already stores `CommandRouted` events (source, intent, latency, `llm_used`). Phase 4 fixtures quantified rule coverage. Phase 7 turns that corpus into suites — real usage teaches the rules what to cover next.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Golden JSONL, versioned | Reproducible scores across changes | Hand-picked demo commands as “proof” |
| Provider switch `fake|real|rules` | Same suites score rules vs fake vs real LLM (Phase 13) | Benchmarks that only work with one provider |
| Measured numbers only | README gains numbers with dataset/provider notes | Invented accuracy claims |

---

## 2. Where this phase sits

- **Depends on:** Phase 3 telemetry, Phase 4 routing fixtures, Phase 1 fake provider port.
- **Unlocks:** Phase 8 extraction/classification quality gates, Phase 12 `flow_edit` scoring, Phase 13 fake-vs-real comparison.
- **Out of scope:** real LLM runs in CI (Phase 13 decides provider by these results), publishing any number before it is measured.

Layout (plan §3): `benchmarks/` (golden JSONL, runner, results) at repo root level.

---

## 3. What you will build

1. **Runner CLI:** `--suite <name> --provider fake|real|rules` → versioned golden JSONL in, timestamped results JSON out (dataset version, source, per-suite accuracy; for `command_routing`: intent accuracy EN/FA separately, entity-slot accuracy, rule-hit rate, misroute rate, simulated LLM-fallback rate, latency).
2. **Seeded suites:** `command_routing` (~30 commands incl. Persian, from the Phases 3–4 corpus), `item_extraction`, `classification`, `flow_edit` (command shapes used in Phase 12).
3. **Fake-provider intelligence:** `FakeLLMProvider` gains deterministic extraction/classification rules behind the same port Phase 8 will use.
4. **Benchmarks answer:** `show_benchmarks` command renders suite rows + routing panel (hit-rate dial + recent `CommandRouted` log) in the left workspace.

---

## 4. UI test (exact script)

1. Run the suites → Benchmarks answer (via chat) shows rows per suite plus the routing hit-rate.
2. Corrupt one golden label (test-only) → failure names the case.
3. Compare the recent-routing log with the `rule · no LLM` chips from Phase 3/4 usage — they must match.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Breaking a normalization rule (test-only) visibly drops FA routing accuracy.
- [ ] Results JSON carries dataset version + provider/source; no fabricated numbers anywhere.
- [ ] `show_benchmarks` renders from measured runs only.
- [ ] Close the phase: tick Phase 7 in `README.md`, learning-log paragraph, commit naming Phase 7.

## 6. Comprehension check

<details>
<summary>1. Why separate EN and FA intent accuracy?</summary>

Normalization bugs are usually script-specific; a blended score would hide FA regressions behind EN passes (the done-when test exploits exactly this).
</details>

<details>
<summary>2. Why keep the provider switchable in the runner?</summary>

Phase 13 compares rules vs fake vs real on identical datasets. One harness, three providers — otherwise scores are not comparable.
</details>

## 7. Common pitfalls

- **Publishing “results” before running:** README numbers appear only with dataset version + provider notes (`README.md` Benchmarks rule).
- **Golden sets edited to pass:** version datasets; a failing case means fix code or consciously re-version data with a reason.
- **Fake provider growing secret real-LLM behavior:** it stays deterministic and offline; CI uses fake/rules only.

## 8. Next phase preview — Phase 8

AI-assisted request drafting with the fake provider: free text → prefilled draft form, manual confirmation preserved. See [`phase-08-ai-request-drafting.md`](phase-08-ai-request-drafting.md).
