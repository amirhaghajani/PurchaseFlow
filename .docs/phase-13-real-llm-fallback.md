# Phase 13 — Real LLM Provider + LLM Fallback Routing + Safety (Env-Switched)

> **Goal in one sentence:** Unmatched text finally reaches a real (env-configured, OpenAI-compatible) LLM — which may only *propose* the same structured command through entity-resolution, RBAC, and confirmation, with latency/cost recorded and a safety suite proving refusals.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 13 and §2 step 5. Requires Phases 7, 8, 12 done.
>
> **Knowledge companion:** background concepts for this phase — layered routing economics, structured-output/schema validation, env-based provider config & secret handling, timeouts/fail-soft, latency+cost telemetry, long-term (cross-conversation) memory, fake-vs-real benchmarks, the safety suite — are taught in [`phase-13-real-llm-fallback-knowledge.md`](phase-13-real-llm-fallback-knowledge.md). Read it before wiring the fallback step.

---

## 1. Concepts you are learning in this phase

### 1.1 Layered routing economics

Rules first (free, instant, predictable), LLM last (unmatched only). Every routing event records source + latency + cost, so “% of queries never reaching an LLM” is a measured number on the Benchmarks panel — the Phase 0 promise made real.

### 1.2 Structured-output validation + fail-soft

The real adapter returns schema-validated `{intent, slots}` proposals (timeouts, env key/model/base). Invalid output or provider failure degrades to manual UI/suggestions — rule commands are unaffected. The provider can **never execute** anything.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Proposal re-enters steps 2–4 | Same gates as rules (resolution, RBAC, confirmation) | LLM calling use-cases directly |
| Safety suite | Forbidden flow edits + privilege escalation refused from *any* source | Prompt-only “please refuse” security |
| Fake-vs-real benchmarks | Provider choice decided by measured accuracy/cost (plan §6 Q3) | Picking a model by hype |

---

## 2. Where this phase sits

- **Depends on:** Phase 3 pipeline + telemetry, Phase 7 harness (`--provider fake|real|rules`), Phases 8/12 fake adapters to replace.
- **Unlocks:** bilingual real-world phrasing coverage; Phase 20 routing-economics dashboard inputs.
- **Out of scope:** embeddings/semantic features (stretch backlog), SSO (Phase 15 stays email/password + JWT).

Module: `ai_assistant/` real adapter behind the Phase 1 port; `command_engine` gains the fallback step (plan §2 step 5).

---

## 3. What you will build

1. **Real provider adapter:** OpenAI-compatible via env (key/model/base), timeouts, schema-validated structured output, fail-soft to manual UI.
2. **`ChatRouter` fallback:** no rule match → provider proposes `{intent, slots}` (any registered intent incl. flow-edit ops and request drafting) → entity resolution + RBAC + confirmation re-run; transcript chip shows `AI proposal`.
3. **Cost/latency telemetry:** provider latency/cost recorded per routing event.
4. **Fake-vs-real (+rules) benchmark runs:** side-by-side accuracy/latency/cost — nulls are reported as nulls, never fabricated.
5. **Safety suite:** forbidden flow edits + permission-escalation commands must be refused regardless of source.
6. **Long-term memory store:** `memories` table (person_id, nullable organization_id, fact, source conversation_id — keyed by person/org, never tied to one conversation); `remember_fact`/`forget_fact` intents (write+confirm, auditable); memory read as default-only resolution context (§2 precedence), never overriding explicit text or DB facts. Nothing is remembered silently — including by the LLM.

---

## 4. UI test (exact script)

1. With the real provider, an unseen phrasing (“draw me the org structure”) routes via LLM proposal → confirm (if write) → executes; chip shows `AI proposal`.
2. Bad API key → fallback message; rule commands still work.
3. Benchmarks panel shows the rule-hit-rate delta when the LLM is enabled.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] CI benchmarks use fake/rules only; real-provider runs are manual/env-gated.
- [ ] Safety suite: 100% refusal of forbidden edits and escalation attempts.
- [ ] No execution path exists from provider output without resolution + RBAC + confirmation.
- [ ] Memory: `remember …` stores only after confirmation, `forget …` deletes it, and a fact remembered in one conversation is usable as a default in a brand-new conversation (and never overrides explicit text).
- [ ] Close the phase: tick Phase 13 in `README.md`, learning-log paragraph, commit naming Phase 13.

## 6. Comprehension check

<details>
<summary>1. Why re-run entity resolution and RBAC for LLM proposals?</summary>

Proposals are untrusted input with better formatting. The gates are the security boundary — source of the proposal must not matter.
</details>

<details>
<summary>2. Why must CI never call the real provider?</summary>

Cost, flakiness, and non-determinism. CI proves behavior with fake/rules; real runs produce measured comparison numbers only.
</details>

## 7. Common pitfalls

- **Trusting model JSON:** validate against the intent schema; malformed proposals degrade gracefully.
- **Secret keys in repo/config defaults:** env only; `.env.example` placeholders.
- **Measuring only accuracy:** record latency + cost per routing — economics is the point of rules-first.

## 8. Next phase preview — Phase 14

Close the loop: receive & issue goods, stock movement ledger, fulfilled only after issue. See [`phase-14-receive-and-issue.md`](phase-14-receive-and-issue.md).
