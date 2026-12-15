# Phase 7 Knowledge — Benchmark Harness, Golden Datasets, Metrics & the Fake Provider

> **Purpose:** the background knowledge Phase 7 assumes. The *build instructions and UI test* live in [`phase-07-benchmark-harness.md`](phase-07-benchmark-harness.md); this file teaches the concepts behind them — benchmarks as regression suites, golden JSONL datasets and versioning, runner design, routing metrics, fake-provider intelligence, and the telemetry→dataset flywheel.
>
> Prerequisites: previous phase knowledge in [`phase-06-workflow-engine-v1-knowledge.md`](phase-06-workflow-engine-v1-knowledge.md) (engine done), plus [`phase-03-command-engine-read-knowledge.md`](phase-03-command-engine-read-knowledge.md) §9 (telemetry, routing tests) and [`phase-04-command-engine-write-knowledge.md`](phase-04-command-engine-write-knowledge.md) §9 (fixtures). Read in order.

---

## 1. Benchmarks as regression suites — tests you can watch fail

A **regression suite** is a fixed set of cases with known-correct answers, re-run after every change to prove you did not break something that worked. A **benchmark** is the same idea used to *score* a system (rules, fake provider, real LLM) on that fixed set. Phase 7 turns Phases 3–4's pytest fixtures (P04 knowledge §9) into scored suites: `command_routing`, `item_extraction`, `classification`, `flow_edit`.

The done-when proves the mechanism (guide §5): deliberately break one FA normalization rule (P03 knowledge §2) in a test-only change, re-run, and FA routing accuracy must visibly drop. If scores cannot move, they measure nothing. Conversely, a failing golden case means *fix the code* — or consciously re- constitutes the dataset with a recorded reason (§6) — never quietly edit the expected answer to pass.

## 2. Golden datasets — versioned JSONL with known answers

A **golden dataset** is a file of input→expected-output pairs fixed in advance ("golden" = treated as ground truth). **JSONL** (JSON Lines) stores one JSON object per line — easy to diff in git, append to, and stream. Suite `command_routing` (~30 commands incl. Persian, seeded from the Phases 3–4 corpus) looks like:

```jsonl
{"id": "cr-001", "lang": "en", "text": "show me the organization chart", "expect": {"intent": "show_org_chart", "slots": {}}}
{"id": "cr-002", "lang": "fa", "text": "نمودار سازمانی را نشان بده", "expect": {"intent": "show_org_chart", "slots": {}}}
{"id": "cr-003", "lang": "en", "text": "who is in the IT unit?", "expect": {"intent": "show_unit", "slots": {"unit": "Org1/IT"}}}
```

**Dataset versioning**: each suite file carries a version (e.g. `command_routing@v3`); results record which version produced them (§3). Bump the version when cases are added/fixed, with the reason in the commit — scores across different versions are not comparable, and silently editing goldens destroys reproducibility (plan §3 `benchmarks/` layout).

## 3. Runner design — one CLI, three providers, timestamped results

The **runner** is a CLI: `--suite <name> --provider fake|real|rules` (guide §3). **Provider** here means the system under test behind the same port (P01 knowledge §10.2): `rules` = the deterministic engine alone, `fake` = `FakeLLMProvider`, `real` = the real LLM adapter (Phase 13 adds it; the switch exists now so datasets stay comparable).

```text
golden JSONL (versioned) ─▶ runner ─▶ system under test (fake|real|rules)
                           │
                           └─▶ results JSON {suite, dataset_version, provider, timestamp, metrics...}
```

Every run writes a **timestamped results JSON** carrying dataset version + provider/source (§8). That stamp is what makes a number trustworthy: "FA intent accuracy 0.93" is meaningless without *which dataset, which provider, when*. **Latency** is recorded per case (§4) so percentiles are computed from measured runs, never estimated.

## 4. Metrics — what is scored, and how each number is computed

A **metric** is a defined formula over case outcomes; define it before looking at results. For `command_routing` (plan §4 Phase 7):

| Metric | Formula | Question it answers |
|---|---|---|
| Intent accuracy (EN / FA separately) | correct intents ÷ cases in that language | Does routing work per language? (never blended: a FA bug hides behind EN passes) |
| Entity-slot accuracy | correct resolved slots ÷ slot-bearing cases | Did `{unit}`/org/person resolve to the right row (P03 knowledge §4)? |
| Rule-hit rate | cases matched by rules ÷ all cases | How much never needs an LLM (the cost-saving proof) |
| Misroute rate | cases matched to the *wrong* intent ÷ all cases | Worse than a miss (a miss can clarify; a misroute acts wrongly) |
| Simulated LLM-fallback rate | unmatched cases ÷ all cases | Share that *would* reach the LLM in Phase 13 |
| Latency percentiles | p50/p95 of per-case latency_ms | Typical and tail response time, not just averages |

A **percentile** (p95) means "95% of cases were at or below this value" — robust to a few slow outliers in a way a mean is not. Correctness of a case = predicted `{intent, slots}` equals the golden `expect` (slot values resolved against the seeded orgs, e.g. `Org1/IT`).

## 5. Fake-provider intelligence — deterministic, offline, behind the port

**Fake-provider intelligence** pits the port's rules in the fake adapter: `FakeLLMProvider` gains deterministic extraction/classification rules (find catalog item names + quantities in text; propose a category) behind the exact provider port Phase 8's UI will call (P01 knowledge §10.2). "Intelligence" here means *useful canned behaviour*, not a model: same input → same output, offline, zero cost, identical in CI.

The discipline (guide §7): the fake must never *secretly* call a real model or network — then CI scores measure whatever the network felt like that day. Deterministic fakes are what let `item_extraction`/`classification`/`flow_edit` suites score Phase 8/12 behaviour before any real LLM exists, and let Phase 13 compare fake-vs-real on identical datasets.

## 6. The dataset flywheel — telemetry teaches the rules what to cover

**Telemetry → dataset flywheel** (guide §1.2): Phase 3 stores a `CommandRouted` event per routing (P03 knowledge §9: source, intent, latency, `llm_used`); Phase 4 fixtures quantified rule coverage. Phase 7 closes the loop:

```mermaid
flowchart LR
  A["Real chat usage<br/>CommandRouted events"] --> B["Unmatched / misrouted cases spotted"]
  B --> C["Add golden cases<br/>(dataset version bump)"]
  C --> D["Runner scores<br/>EN/FA accuracy, hit rate"]
  D --> E["Fix normalization / patterns"]
  E --> A
```

Real usage surfaces phrasings the fixtures missed; they become golden cases; the next run proves the fix. This is a **flywheel** — each turn (usage → cases → fix → usage) makes the rules better — and it is why telemetry was required in Phase 3, not bolted on now.

## 7. The Benchmarks answer — results rendered from measured runs only

`show_benchmarks` (P03 knowledge §8 nav launcher) renders suite rows + a routing panel (hit-rate dial + recent `CommandRouted` log) in the left workspace. **Rendered from measured runs only**: the answer reads the latest results JSON files (§3) and live telemetry (§6); it invents nothing. The UI test cross-checks the panel's recent-routing log against the `rule · no LLM → tab: …` chips seen in the transcript during Phases 3–4 (guide §4 step 3) — two independent records agreeing is the honesty check.

Corrupting one golden label must produce a named failure ("case cr-002: expected … got …") — a runner that only prints a percentage cannot teach you anything.

## 8. Honest numbers — measured, stamped, never fabricated

The project rule (plan §5, README Benchmarks rule): numbers appear only with dataset version + provider notes, from runs actually executed. A results JSON missing its stamp is not a result. This phase publishes nothing itself — it builds the machinery (runner, suites, fake intelligence, answer) that Phase 8 gates on, Phase 12 scores flow-edit proposals with, and Phase 13 must satisfy with `safety suite 100% refusal` under both fake and real providers. Fabricated accuracy would poison every one of those later decisions.

## 9. Worked example — reading one run honestly

A results file (§3) is a self-describing record. Keep its shape boring and complete:

```json
{
  "suite": "command_routing",
  "dataset_version": "command_routing@v3",
  "provider": "rules",
  "ran_at": "2026-12-15T10:00:00Z",
  "metrics": {
    "intent_accuracy_en": 1.0,
    "intent_accuracy_fa": 0.93,
    "entity_slot_accuracy": 0.97,
    "rule_hit_rate": 0.97,
    "misroute_rate": 0.0,
    "simulated_llm_fallback_rate": 0.03,
    "latency_ms_p50": 4,
    "latency_ms_p95": 11
  },
  "failures": [
    {"id": "cr-017", "lang": "fa", "expected": "show_unit", "got": null}
  ]
}
```

Read it as a sentence: *"On `command_routing@v3`, the `rules` provider routed every EN case correctly and 93% of FA cases; one FA case (`cr-017`) matched nothing and would fall back to the LLM; typical latency is 4 ms (p50), tail 11 ms (p95)."* Three habits make the reading honest:

- **Name the failure.** `cr-017` is actionable (a FA phrasing the registry lacks → flywheel case, §6); "97% accurate" alone is not.
- **Separate the languages.** The blended intent accuracy here would be ≈0.97 — hiding exactly the FA gap the done-when test exploits (§4).
- **Compare like with like.** Next run must use the same dataset version (or a recorded bump, §2) and ideally the same provider before claiming a rule change helped; Phase 13's fake-vs-real comparison depends on it (§3).

A corrupted-label run (guide §4 step 2) shows the same JSON shape with a *named* mismatch — `expected` ≠ `got` on the exact case you touched — which is how you know the runner measures the engine, not the file.

### 9.1 Latency — recorded per case, reported as percentiles

- The runner times **each case** (request → answer) and stores `latency_ms` beside the outcome; suite percentiles (p50/p95, §4) are computed from those stored values.
- Rule-provider latency is milliseconds; fake-provider runs are also offline-cheap by design (§5) — so Phase 7 latency mostly proves the harness overhead is negligible, and Phase 13 adds the real provider's network latency to the same fields.
- Never estimate or copy a latency number from a demo — a percentile without its per-case measurements behind it is an invented number (§8).

## 10. Pitfalls expanded

- **Publishing results before running** → invented numbers in README. Stamp dataset version + provider + timestamp (§3, §8).
- **Editing goldens to pass** → the suite stops testing anything. Fix code, or bump dataset version with a reason (§2).
- **Blended EN/FA accuracy** → FA normalization regressions invisible. Score separately, always (§4).
- **Fake provider calling a real model/network** → non-deterministic, non-offline CI. Canned rules only (§5).
- **Provider hardcoded in the runner** → Phase 13 cannot compare rules/fake/real. Keep `--provider` switch (§3).
- **Percentages without case names** → a failure you cannot act on. Name the case (§7).
- **Measuring latency by estimate** → record per-case `latency_ms`, report percentiles (§4).
- **Treating demo commands as the suite** → hand-picked inputs prove nothing (guide §1.1). Golden corpus from fixture/telemetry flywheel (§6).

## 11. Glossary

| Term | One-line meaning |
|---|---|
| Benchmark / regression suite | Fixed golden cases scored after every change; falling scores = broken behaviour |
| Golden dataset | Versioned JSONL of input → expected output, treated as ground truth |
| JSONL | One JSON object per line; diffable, appendable dataset format |
| Runner | CLI (`--suite --provider`) scoring a suite into a results JSON |
| Provider switch | `fake` / `real` / `rules` — the same port, three systems under test |
| Results JSON | Timestamped `{suite, dataset_version, provider, metrics}` — the only quotable number |
| Rule-hit / misroute / fallback rate | Share matched correctly / matched wrongly / unmatched (would reach LLM) |
| Percentile (p95) | Value 95% of cases were at or below; tail latency, outlier-robust |
| Dataset flywheel | Usage telemetry → new golden cases → fixes → better rules → more usage |
| Fake-provider intelligence | Deterministic canned rules behind the provider port; offline, reproducible |

**Next step:** the hands-on sequence — runner CLI, seeded suites from the Phases 3–4 corpus, fake extraction/classification rules, `show_benchmarks` answer — is in [`phase-07-benchmark-harness.md`](phase-07-benchmark-harness.md) §3–§5.
