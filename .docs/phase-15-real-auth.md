# Phase 15 — Real Authentication (Replace “Act As”)

> **Goal in one sentence:** Demo impersonation becomes real login — Account↔︎Person with hashed passwords and JWT, `platform_admin` on the account, and server-side RBAC on every endpoint.
>
> **Status:** planned, not started. Source: [`.docs/purchaseflow-plan.md`](purchaseflow-plan.md) §4 Phase 15 and §6 Q5. Requires Phase 14 done. SSO is out of scope.
>
> **Knowledge companion:** background concepts for this phase — authentication vs authorization, Account-Person 1:1 and `platform_admin`, password hashing (salt, slow hashes), JWT anatomy/expiry/trade-offs, server-derived active-org context, the dev-only bypass, the endpoint trust audit — are taught in [`phase-15-real-auth-knowledge.md`](phase-15-real-auth-knowledge.md). Read it before issuing the first token.

---

## 1. Concepts you are learning in this phase

### 1.1 AuthN vs AuthZ split

**Authentication** (who are you?) = Account login linked 1:1 to a global Person. **Authorization** (what may you do here?) = tiered RBAC from assignments in the active organization, plus the account's global `platform_admin` flag. Conflating them caused the demo switcher; this phase separates them properly.

### 1.2 No endpoint trusts client-sent ids

Current person and active org derive from the token + assignments server-side. The “Act as” switcher becomes a **dev-env-only bypass, off by default** — and an audit proves no endpoint accepts a client-sent person/org id as authority.

| Concept | Why it matters here | What it forbids later |
|---|---|---|
| Password hashing + JWT | Standard credential verification, stateless sessions | Plaintext passwords; server-trusted client ids |
| Switcher = member orgs only | Active-org context mirrors real assignments | Selecting orgs you don't belong to |
| Dev bypass off by default | Demo convenience cannot leak into real runs | Shipping the impersonation switcher enabled |

---

## 2. Where this phase sits

- **Depends on:** Phases 2–4 (persons, assignments, RBAC gates already enforced server-side — now with a real identity behind them).
- **Unlocks:** Phase 22 golden path “login → …” on Kubernetes; any real deployment.
- **Out of scope:** SSO/OAuth providers (explicit non-goal, plan §6 Q5), password-reset flows beyond the minimal register/login unless needed for tests.

Module: `backend/app/access/` (accounts/auth) per plan §3.

---

## 3. What you will build

1. **Register/login:** Account↔Person, password hashing, JWT issuance; `platform_admin` flag lives on the account.
2. **Context from token:** active-org switcher offers only orgs where the person holds assignments; server derives person/org from the token.
3. **Server-side RBAC everywhere:** every endpoint re-checks permissions; tampered org/person ids in URLs/bodies are ignored or 404.
4. **Switcher demotion:** “Act as” becomes dev-env-only, off by default.
5. **Seed demo logins** documented (Sara, platform_admin, etc.) for UI tests.

---

## 4. UI test (exact script)

1. Login as Sara → only Org1/Org2 contexts selectable (her assigned orgs).
2. Tamper a cross-org URL → 404.
3. As a member, run `add_organization` → refusal (rule path, no LLM).
4. Logout → login redirect.

---

## 5. Verification checklist (the plan's "done-when")

- [ ] Audit + tests: no endpoint trusts client-sent person/org ids.
- [ ] Cross-org URL tampering → 404; member privilege-escalation commands refused.
- [ ] Dev bypass off by default; passwords hashed; demo logins documented.
- [ ] Close the phase: tick Phase 15 in `README.md`, learning-log paragraph, commit naming Phase 15.

## 6. Comprehension check

<details>
<summary>1. AuthN vs AuthZ in one line each?</summary>

AuthN: the token proves *which Person* you are. AuthZ: your assignments in the active org (plus `platform_admin`) decide *what* you may do — enforced per command/step server-side.
</details>

<details>
<summary>2. Why keep a dev-only switcher at all?</summary>

Local UI tests and demos need fast persona switching — but only behind an explicit dev flag, never in a default deployment.
</details>

## 7. Common pitfalls

- **Authorizing in the frontend:** hiding buttons is UX; the server must refuse unauthorized commands (already the Phase 4 rule — now with real identities).
- **Trusting `org_id` query params:** context derives from token + assignments; client values are hints at most.
- **Leaving the bypass enabled:** default-off is part of done-when, verified by audit.

## 8. Next phase preview — Phase 16

Notifications + pending-step reminders with Celery/Redis. See [`phase-16-notifications-reminders.md`](phase-16-notifications-reminders.md).
