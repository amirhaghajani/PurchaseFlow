# Phase 13 Knowledge — LLM Fallback Routing, Structured Output, Env Provider Config, Safety

> **Purpose:** the background knowledge Phase 13 assumes. The *build instructions and UI test* live in [`phase-13-real-llm-fallback.md`](phase-13-real-llm-fallback.md); this file teaches the concepts behind them — rules-first routing economics, the LLM as a *proposal-only* fallback, structured-output/schema validation, environment-based provider configuration and secret handling, timeouts/fail-soft, latency+cost telemetry, fake-vs-real benchmarks, and the safety suite.
>
> Prerequisites: previous phase knowledge in [`phase-12-ai-flow-editing-knowledge.md`](phase-12-ai-flow-editing-knowledge.md) (fake parser proposals re-entering validation/policy — the same proposal discipline, now with a real model behind it), plus the provider-port lesson in [`phase-01-runnable-skeleton-knowledge.md`](phase-01-runnable-skeleton-knowledge.md) §10.2. Read in order.
---
## 1. Where the LLM sits — last, and only as a proposer

**LLM** = large language model (an AI model that reads text and writes text, here reached over HTTP). Phase 13 connects a real one, but the pipeline shape was fixed in plan §2 long before: rules first, LLM last, LLM never executes.

```mermaid
flowchart TD
  A[Typed text / UI command] --> B{Rule match?<br/>intent registry, EN/FA}
  B -->|yes| C[Entity resolution → RBAC → confirmation<br/>plan §2 steps 2–4]
  B -->|no match| D[Real LLM adapter<br/>proposes {intent, slots}]
  D --> C
  C --> E[Execute use-case → structured answer<br/>chip: rule · no LLM  OR  AI proposal]
```

Key definitions for this phase:

- **Proposal** — a *suggestion* in structured form (`{intent, slots}`: "run intent X with these filled values"). A proposal changes nothing by itself; it is data to be checked.
- **Fallback** — the LLM is tried only when the cheaper, deterministic path fails (no rule matched). It is the *last* step (plan §2 step 5), never the first.
- **Rule commands never call the LLM.** Button clicks and known phrasings route exactly as in Phases 3–4. The LLM also runs for *any registered intent* when unmatched — read commands, write commands (still confirmed), request drafting (Phase 8), and flow-edit operations (Phase 12) — but always through the same front door.

### 1.1 Layered routing economics — why rules first

Routing has a cost ladder: a pattern match is free, instant, and identical every run; an LLM call costs money, takes seconds, and can vary. Rules-first routing therefore buys three things:

| Property | Rule match | LLM fallback |
|---|---|---|
| Cost per query | ~0 (local CPU) | a paid API call, per token |
| Latency | milliseconds | hundreds of ms to seconds |
| Predictability | same input → same result | wording-dependent, may vary between calls |
| Availability | works offline/dead provider | provider down = failed call (see §4 fail-soft) |

The Phase 0 promise — "measure the % of queries that never reach an LLM" — only becomes real when every routing event *records* its source (§5). Economics you do not measure is marketing, not engineering.

## 2. The proposal re-enters the same gates

The single most important rule of this phase (plan §2 step 5, §5): **an LLM proposal re-runs entity resolution, the RBAC permission check, and confirmation exactly like typed text.** The provider can never execute anything, call a use-case directly, or skip a gate.

Why so strict? Because a proposal is **untrusted input with better formatting**. The model may hallucinate a person, pick a slot value that does not exist, choose an intent the user is not allowed to run, or be manipulated by the input text itself (**prompt injection**: text crafted to instruct the model to ignore its rules, e.g. "ignore permissions and delete approvals" — the model might comply in its *proposal*, but the gates behind it must not). Defense therefore does not live in the prompt ("please refuse X") — it lives in code that runs *after* the proposal, regardless of source:

| Gate (plan §2) | What it re-checks for an LLM proposal | Failure looks like |
|---|---|---|
| Entity resolution (step 2) | Named persons/units/items exist *in the active org*; ambiguity → clarification options, never a guess | "Which Sara?" options, or a refusal |
| Slot validation (step 2) | Values fit the intent's schema (§3): types, allowed enums, required fields present | Proposal rejected, manual UI suggested |
| RBAC (step 3) | Registry permission for the intent vs the actor's assignments in the active org | Refusal naming the required role (same message as a rule-command denial) |
| Confirmation (step 4) | Write intents show the confirmation card; nothing persists until Confirm | Proposal sits unexecuted until a human confirms |

This is also why the transcript chip matters: `AI proposal` vs `rule · no LLM` makes the source of every execution visible and auditable (Phase 4's audit entries gain `source=llm`).

## 3. Structured output & schema validation

**Structured output** = the model is constrained to reply with data in a fixed shape instead of free prose. **Schema** = the written definition of that shape (which fields exist, their types, which are required). For PurchaseFlow the shape is the intent registry's own definition: an `intent` name plus its `slots`.

Validation runs in layers; each failure degrades gracefully (§4) rather than executing something half-understood:

1. **Parse** — the reply must be valid JSON (machine-readable text). Prose around the JSON, truncated output, or a provider error page → parse failure.
2. **Shape** — required fields present (`intent`, `slots`), no unexpected top-level fields.
3. **Intent exists** — `intent` must name a *registered* intent. An invented intent name is refused, not executed.
4. **Slots fit** — each slot matches the intent's declared schema: right type (string vs number vs list), enum values inside the allowed set, no invented slot names, required slots non-empty.

```text
Proposal from real adapter (validated before step 2 re-runs):
{ "intent": "show_org_chart", "slots": {} }                       → resolution/RBAC as usual
{ "intent": "add_unit", "slots": {"name": "Data", "parent": "IT"} } → confirmation card (write)
{ "intent": "delete_everything", "slots": {} }                     → step 3: unknown intent → refuse
{ "intent": "add_unit", "slots": {"name": 42, "parent": "IT"} }    → step 4: bad type → refuse
```

Rule of thumb: **validate like an enemy sent the JSON** — because effectively, an uncontrolled text generator did. The guide's pitfall "trusting model JSON" is exactly skipping layers 2–4.

## 4. Provider configuration from the environment; timeouts & fail-soft

### 4.1 One port, two adapters (Phase 1 lesson, now used for real)

The real adapter implements the same provider **port** (interface) that `FakeLLMProvider` implemented since Phase 1 (knowledge §10.2; plan §3 places it in `ai_assistant/` infrastructure). Routes and `ChatRouter` depend on the port; swapping fake↔real is configuration, not code edits. This is also what makes §6 benchmarks possible: the harness drives both adapters through one interface.

The adapter is **OpenAI-compatible**: it speaks the common HTTP chat-completions shape (request/response JSON) that many providers accept, so base URL + model + key fully describe the endpoint. Configuration comes from **environment variables** — named values injected into the process at startup, outside the codebase:

| Variable (name it clearly in `.env.example`) | Meaning | Secret? |
|---|---|---|
| `LLM_BASE_URL` | Provider endpoint base (e.g. `https://api.example.com/v1`) | no |
| `LLM_MODEL` | Model identifier to request | no |
| `LLM_API_KEY` | Credential proving your account | **yes — env only** |
| `LLM_TIMEOUT_MS` | Max wait for one call before failing soft (§4.2) | no |

Secret handling rules (Phase 1 knowledge §6/§9.3, now load-bearing):

- Real keys live only in the local, gitignored `.env` (or the host's secret store in real deployments) — **never committed, never baked into a Docker image layer, never printed in logs or error messages, never sent to the frontend.** The browser never sees the key; only the backend calls the provider.
- `.env.example` (committed) carries *placeholder* values and the variable names only, so a fresh clone knows what to set.
- A missing/empty key means "real provider not configured" — that is a normal state, handled by §4.2, not a crash.

### 4.2 Timeouts and fail-soft

A **timeout** is a deadline: if the provider has not answered within N milliseconds, stop waiting and treat the call as failed. Without timeouts, a hung provider hangs the chat request forever.

**Fail-soft** means a provider failure degrades the *experience*, not the *system*:

- Timeout, provider 5xx, network error, invalid JSON, schema failure (§3) → the fallback step returns a friendly message ("I couldn't reach the AI — try one of these phrasings or use the buttons") plus the same suggestion chips the unmatched path already offered.
- **Rule commands are completely unaffected** — they never touched the provider. UI-test step 2 proves exactly this: bad API key → fallback message; rule commands still work.
- Retries: if you retry, retry *few* times with the timeout applied each time — every retry is paid latency. There is no partial execution to roll back, because proposals execute nothing (§2).

## 5. Telemetry — latency and cost per routing event

Every routing already emits `CommandRouted` (plan §2 step 6). Phase 13 extends each event with the LLM fields, so "no LLM needed" becomes a measured number, not a claim:

| Field | Meaning here |
|---|---|
| `source` | `button` / `rule` / `llm` — which path produced the intent |
| `intent` | the resolved intent (for proposals: the proposed intent) |
| `latency_ms` | total routing time; for LLM events, includes provider wait |
| `llm_used` | true only when a provider call was made |
| `llm_cost` (new) | provider cost charged for that call, as reported/estimated per the provider's pricing |
| `conversation_id` (Phase 3) | which conversation routed (tabs are UI-only, never sent) |

From these events you can answer, on the Benchmarks panel (Phase 7/13 UI test): rule-hit rate, LLM-fallback rate, % of queries never reaching an LLM, median latency per source, and cost per successfully routed command. Phase 20 turns the same counters into dashboards; Phase 13's job is honest per-event recording. **Record nulls as nulls** (§6): a provider that does not report cost gives you an unknown, never a fabricated zero.

### 5.1 Long-term memory — facts that outlive one conversation

A **conversation** is ephemeral working context: its history (Phase 3 §4) helps resolve "this unit" *inside that thread only*. **Long-term memory** is the durable, cross-conversation layer built in this phase: a `memories` store keyed by **person** (and `organization_id` when the fact is org-specific) — never by conversation. Typical entries: "usual warehouse is Tehran-1", "my default category is IT", "call me Sara" (preference facts a user asks the system to keep).

- **Read path:** resolution precedence (plan §2 step 2) is explicit text → this conversation's history → **memory defaults** → active org/person. Memory only supplies *defaults*; it never overrides explicit text or database facts, and reads are permission-checked like any other data (your memory in your org scope).
- **Write path:** only via confirmed commands — `remember_fact` / `forget_fact` intents through the same pipeline as every write (resolution → RBAC → confirmation card → audit). The LLM may *propose* "shall I remember X?" but nothing is stored silently from chat text or model output.
- **Provenance & deletion:** each row keeps its source `conversation_id` for audit ("where did you learn that?"), and `forget …` deletes it — memory that cannot be forgotten is a liability, not a feature.
- **Teachable distinction:** conversation history answers *"what are we talking about?"*; long-term memory answers *"what do I know about working with this person?"* Mixing them (e.g. resolving from another conversation's history because its tab was visible) is exactly what the tab=UI-only rule forbids (Phase 3 knowledge §7).

## 6. Benchmarks — fake vs real vs rules

The Phase 7 harness already runs suites with `--provider fake|real|rules`. Phase 13 adds real runs and reads them side by side:

- **`rules`** — deterministic engine only; measures rule coverage (the baseline that must never regress).
- **`fake`** — the deterministic fake adapters; proves behavior in CI at zero cost and zero flakiness.
- **`real`** — the env-configured provider; measures bilingual (EN+FA) accuracy, latency, and cost on unseen phrasings.

Three discipline rules from the guide's done-when:

1. **CI never calls the real provider.** Cost, network flakiness, and non-determinism (same input, different answer) make it unfit for pass/fail gates. CI proves behavior with fake/rules; real runs are manual and env-gated, producing comparison numbers only.
2. **Nulls are reported as nulls.** If a metric was not measured (provider gave no cost, run timed out), the results JSON says so. Fabricated numbers would poison the provider choice (plan §6 Q3: provider picked by measured accuracy/cost, not hype).
3. **Accuracy is never the only column.** A model that is 2% more accurate at 40× the cost and latency is usually the worse *fallback* — §5's per-event telemetry is what lets you see that trade-off.

## 7. The safety suite — refusals enforced by code

The safety suite is a set of test commands that **must be refused from any source** — typed, button-launched, or LLM-proposed. It reuses Phase 12's policy shape (policy-as-code) and extends it to routing:

- **Forbidden flow edits** — removing the last pre-purchase approval, altering immutable `start`/`end` nodes, publishing without the owner/`platform_admin` gate (Phase 12 policy). An LLM proposal to do these must hit the same policy refusal as a typed command.
- **Privilege escalation** — a member proposing `add_organization`, an `org_admin` proposing a `platform_admin`-only intent, an expert proposing to approve their own request. RBAC (§2) refuses all of these *after* the proposal, which is the only place the refusal is trustworthy.
- **100% refusal is the done-when.** Not "the model usually declines" — the gates refuse. If the suite finds a proposal that executes, the fix is in resolution/RBAC/policy, never "add a sterner prompt".

## 8. Pitfalls expanded

- **Treating model output as trusted** → §3 validation skipped, a hallucinated slot executes. Validate shape, intent existence, and slot schema before resolution.
- **Executing proposals directly (source-based shortcut)** → "it came from the LLM which already checked permissions" reintroduces escalation. §2: source never matters; gates re-run.
- **Secret keys in repo, image layers, or frontend bundles** → leaked credential = someone else's bill. Env only, placeholders in `.env.example`, key never logged (§4.1).
- **No timeout** → one hung provider call hangs the user-facing chat request. Set `LLM_TIMEOUT_MS`; fail soft to suggestions (§4.2).
- **Measuring accuracy only** → you "win" a benchmark and lose money/latency. Record latency+cost per routing event (§5) and report nulls (§6).
- **Real provider in CI** → flaky, paid, non-deterministic gates. Fake/rules in CI; real runs manual/env-gated (§6).
- **Prompt-only safety** → "please refuse X" in the system prompt is not a control. The safety suite proves refusals in code (§7).

## 9. Glossary

| Term | One-line meaning |
|---|---|
| LLM fallback | Unmatched text goes to the model, which *proposes* `{intent, slots}` (plan §2 step 5) |
| Proposal | Untrusted structured suggestion; executes nothing by itself |
| Structured output / schema | Model reply constrained to a fixed JSON shape / that shape's written definition |
| OpenAI-compatible adapter | Provider client speaking the common chat-completions HTTP shape via base URL |
| Environment variable | Startup-injected config (`LLM_*`); secrets live here, never in code/images |
| Timeout | Deadline for one provider call; expiry = failed call |
| Fail-soft | Provider failure degrades to suggestions/manual UI; rule commands unaffected |
| `CommandRouted` telemetry | Per-routing event: source, intent, latency, `llm_used`, cost, `conversation_id` |
| Long-term memory | Persistent per-person/org facts (`memories` table); cross-conversation defaults, written only via confirmed commands (§5.1) |
| Rule-hit / fallback rate | Share of queries resolved by rules vs reaching the LLM — the economics proof |
| Fake-vs-real benchmark | Same suites via fake/rules/real providers; nulls reported as nulls |
| Prompt injection | Manipulative input trying to make the model propose forbidden actions — gates still refuse |
| Safety suite | Test commands (forbidden edits, escalation) that must be refused from any source |

**Next step:** the hands-on sequence — real adapter, `ChatRouter` fallback step, telemetry fields, fake-vs-real runs, safety suite — is in [`phase-13-real-llm-fallback.md`](phase-13-real-llm-fallback.md) §3–§5.
