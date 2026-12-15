# Phase 15 Knowledge — Authentication vs Authorization, Password Hashing, JWT, Server-Side Context

> **Purpose:** the background knowledge Phase 15 assumes. The *build instructions and UI test* live in [`phase-15-real-auth.md`](phase-15-real-auth.md); this file teaches the concepts behind them — authentication vs authorization, Account↔Person 1:1 and the `platform_admin` flag, password hashing (salt, slow hashes), JWT anatomy/expiry/trade-offs, active-org derivation server-side, the dev-env-only bypass, and the endpoint trust audit.
>
> Prerequisites: previous phase knowledge in [`phase-14-receive-and-issue-knowledge.md`](phase-14-receive-and-issue-knowledge.md), plus [`phase-02-multi-org-foundation-knowledge.md`](phase-02-multi-org-foundation-knowledge.md) §2 (tenancy) and §6 (the "Act as" switcher this phase replaces). Read in order.
---
## 1. AuthN vs AuthZ — who you are vs what you may do

Two words that must never be merged:

| | Authentication (AuthN) | Authorization (AuthZ) |
|---|---|---|
| Question | **Who are you?** | **What may you do, here?** |
| PurchaseFlow mechanism | Login: email + password → token naming the Person (via their Account) | Tiered RBAC from *assignments in the active org* + the account's `platform_admin` flag (plan §0/§2 step 3) |
| Failure answer | 401-style "not logged in / bad credentials" | Refusal naming the required role ("requires org_admin") |
| Where | `access/` module at login (plan §3) | Every command/step/endpoint, server-side, per request |

The person model makes the split concrete (plan §1):

- **Person** — the human (name, email). Global, never owned by an org.
- **Account** — the *login identity*, linked **1:1** to a Person (one person, one account; one account, one person). The global **`platform_admin` flag lives on the Account**. One human, many orgs, one login.
- **Assignment** — the person's seat in an org (unit, roles, title). *All* org-level permissions derive from assignments in the active organization.

So the token proves *which Person* you are (AuthN); your assignments in the active org — plus `platform_admin` — decide *what* you may do there (AuthZ). Phases 2–4 already enforced AuthZ correctly; the Phase 2 "Act as" switcher faked AuthN. This phase supplies the real thing without moving a single permission rule.

## 2. Password hashing — store proof, never the password

**Hashing** converts input into a fixed-size fingerprint with a one-way function: easy to compute, practically impossible to invert back to the input. **Encryption**, by contrast, is *reversible* with a key — which is why passwords must be **hashed, never encrypted, and absolutely never stored in plaintext**. If the database leaks, attackers get fingerprints they cannot read.

Two properties make a password hash safe in practice:

- **Salt** — a random value generated per password and stored *alongside* the hash. Salting defeats precomputed lookup tables ("rainbow tables": someone else's precomputed hash dictionary) and makes identical passwords hash differently per user. The salt is not secret; its randomness is the defense.
- **Slow hash (work factor)** — a deliberately expensive algorithm (Argon2 or bcrypt are the standard choices). A fast hash lets an attacker test billions of guesses offline; a slow one (tens-to-hundreds of milliseconds per attempt) makes guessing economically pointless. The cost is paid once at login; the attacker's cost is paid per guess, forever.

Verification never "decrypts" anything: login hashes the presented password *with the stored salt* and compares fingerprints (in constant time, via your library). Standard rules:

| Rule | Why |
|---|---|
| Store only salt + slow hash (Argon2/bcrypt) | DB leak ≠ password leak |
| Never plaintext, never reversible encryption, never log passwords | Logs/backups leak too; reversibility = plaintext with extra steps |
| Hash on register/change; verify by re-hashing candidate | The stored value is proof, not a secret to recover |
| Document seeded demo logins (guide) but store only their hashes like everyone else | Demo convenience must not become a weaker code path |

### 2.1 Register and login, step by step

**Register** (once per Account): generate a fresh random salt → slow-hash the password with that salt → store `(salt, hash)` against the Account ↔︎ Person row. The plaintext password exists only in that one request moment and is never persisted or logged.

**Login** (every time): look up the Account by email → slow-hash the presented password with the *stored* salt → compare with the stored hash (constant-time compare, so timing reveals nothing) → match issues a JWT (§3); mismatch is a generic "bad credentials" (never reveal whether the email exists). Note the asymmetry that makes this safe: the server can *verify forever* without ever being able to *recover* the password — including from a full database dump.

## 3. JWT anatomy — signed claims, expiry, trade-offs

**JWT** (JSON Web Token) is a compact, signed string the server issues at login and the client presents on later requests. Three parts separated by dots, each Base64URL-encoded (**encoded, not encrypted** — anyone can read the payload, so never put secrets or sensitive PII in it):

```text
header.payload.signature
│      │       └─ HMAC/RSA signature over header+payload with the server's secret key
│      └──────── claims: sub (person/account id), exp (expiry), iat (issued-at), …
└─────────────── algorithm identifier (e.g. HS256)
```

```mermaid
sequenceDiagram
  participant C as Browser
  participant S as Backend (access/)
  C->>S: POST /login {email, password}
  S->>S: verify hash (§2)
  S-->>C: JWT {sub: person_id, exp: …} signed
  C->>S: requests with Authorization: Bearer <JWT>
  S->>S: verify signature + exp → derive person (§4)
```

- **Signature** — proves the token was issued by your server and not tampered with (change one payload character and the signature stops matching). Tamper with `sub` to impersonate Sara → signature check fails → rejected.
- **Expiry (`exp`)** — a claims-level deadline; expired tokens are rejected even if correctly signed. Short lifetimes limit damage from a leaked token.
- **Stateless trade-off (know it, don't fear it):** the server keeps no session record — any instance can verify from signature alone. The cost: **revocation is hard before expiry** (logout = client discards the token; a stolen token stays valid until `exp`). Mitigations for later (short expiry + refresh tokens, denylist) exist; Phase 15 keeps it simple: short-lived tokens, immediate redirect on logout.
- The token answers AuthN only. It carries *identity*, never permissions — permissions are re-derived from assignments per request (§4), so they can never go stale inside a token.

### 3.1 The claims you will actually use

| Claim | Meaning | PurchaseFlow use |
|---|---|---|
| `sub` | Subject — who the token is about | Account/Person id; the root of §4 derivation |
| `iat` | Issued-at timestamp | Diagnostics, "tokens issued before X are stale" policies later |
| `exp` | Expiry timestamp | Hard deadline; expired ⇒ rejected even if signature is valid |
| (`iss`/`aud`, optional) | Issuer / intended audience | Pins tokens to *this* deployment, not another service's tokens |

What is deliberately *absent*: roles, org memberships, permissions. Those change independently of login (an assignment can be granted mid-session), so they are read fresh from the database on every request (§4 step 3) rather than frozen into a token at login time.

## 4. Active-org context derived server-side — never trust the client

Since Phase 2 (knowledge §2, rule 3), the rule is: **client-sent org/person ids are hints at most.** Phase 15 makes the token the root of that derivation:

1. Verify the JWT (§3) → authenticated Person (AuthN).
2. Look up that person's assignments → the orgs they may enter. The frontend switcher offers *only* those orgs (`platform_admin` accounts may select any org).
3. Per request, server re-derives person + active org from token + assignments, and re-checks membership (AuthZ). A tampered org id in a URL/body that names an org the person does not belong to → ignored-as-hint / **404** (Phase 2's 404-not-403 rule hides other tenants' existence).

```mermaid
flowchart LR
  T[JWT → Person] --> A[Assignments of Person]
  A --> O{Org selectable?}
  O -->|member org| Ctx[CurrentContext: person + active org]
  O -->|platform_admin| Ctx
  O -->|otherwise| X[404 / refusal]
  Ctx --> RBAC[Per-command RBAC §1]
```

This kills the guide's core pitfall by construction: no endpoint accepts a client-sent person/org id *as authority*, because authority is always re-derived in steps 1–3. Hiding a button in the frontend is UX; the server refusing is security.

## 5. Replacing "Act as" — the dev-env-only bypass

The Phase 2 switcher impersonated any person with a click — acceptable for demos, unacceptable as a shipped default. Phase 15 demotes it:

- The **identity source** becomes the token (§4); the switcher UI changes meaning: it now selects among *your own member orgs* (a context choice, not an impersonation).
- Persona impersonation survives only behind an explicit **dev-environment flag** (env var, e.g. `DEV_ACT_AS_ENABLED`), **off by default**, checked server-side. Local UI tests/demos keep fast persona switching; a default deployment has no impersonation path at all.
- Design win: `CurrentContext` computation has exactly one swap point — token-derived normally, flag-derived in dev — so screens and use-cases never change (Phase 2 knowledge §6 prepared this deliberately).

"Off by default, verified by audit" is part of done-when (§6): a bypass that merely defaults off in documentation, but can be enabled by a stray client header, is not a bypass control.

## 6. The endpoint trust audit — proving no endpoint trusts the client

Phase 15's done-when is an *audit*, so learn its shape: enumerate every endpoint/command path and, for each, ask "if the client sends a forged person/org id here, what happens?" Standard attack-test rows:

| Attack | Expected result | Proves |
|---|---|---|
| Login as Sara; request another org's entity by id | 404 | Org derived server-side; 404-not-403 (§4) |
| Member (non-admin) runs `add_organization` | Refusal (rule path, no LLM) | AuthZ enforced with a real identity (UI test step 3) |
| Forge/tamper token payload (`sub`) | Signature failure → rejected | §3 tamper-evidence |
| Act-as header/param with bypass flag off | Ignored/rejected | §5 dev-only, default-off |
| Expired token presented | Rejected | `exp` enforced |
| Logout → any protected call | Login redirect / 401 | Session-less logout semantics (§3) |

Frontend-only authorization (hiding buttons) fails this audit by definition: the audit attacks the API directly, bypassing the UI entirely. Automate the rows as tests (guide §5) so a future endpoint cannot silently reintroduce client trust.

### 6.1 Running the audit like an attacker

1. **Inventory** — list every HTTP route and every chat intent; each is a row until proven safe ("chat-only" paths count: the chat endpoint is an endpoint).
2. **Attack each row** with forged ids (other org, other person, `platform_admin`-only intent as a member), expired/tampered tokens, and the bypass with its flag off (§5 table).
3. **Check the *shape* of refusals**, not just their existence: cross-org reads must be 404 (existence hidden), privilege refusals must name the required role, bad tokens must reveal nothing about which emails exist (§2.1).
4. **Lock it in as automated tests** run on every change — an audit that lives only in a paragraph decays the first time someone adds an endpoint.

## 7. Pitfalls expanded

- **Storing plaintext or reversibly-encrypted passwords** → any DB/log leak hands attackers working credentials. Salt + slow hash only (§2).
- **Fast hash (plain SHA-256 etc.) for passwords** → billions of offline guesses/sec. Argon2/bcrypt work factor (§2).
- **Secrets/PII inside JWT payload** → payload is readable by anyone holding the token. Identity claims only (§3).
- **Long-lived, irrevocable tokens as "sessions"** → stolen token = long impersonation window. Short `exp`; discard-on-logout semantics understood (§3).
- **Frontend-only AuthZ** → buttons hidden, API still executes. Server re-checks every endpoint (§1, §6).
- **Trusting `org_id` query params / `person_id` bodies** → cross-org leak or impersonation. Derive from token + assignments (§4).
- **Shipping the bypass enabled (or enableable from the client)** → impersonation in production. Dev-env flag, default off, audited (§5, §6).
- **One `is_primary`/primary-org confusion** → permissions come from *all* assignments in the active org, not from a single "main" seat; `is_primary` only picks the submit-time unit (§1, plan §1).

## 8. Glossary

| Term | One-line meaning |
|---|---|
| AuthN / AuthZ | Who you are (token) / what you may do here (assignments + `platform_admin`) |
| Account ↔︎ Person (1:1) | Login identity linked one-to-one to the global human; `platform_admin` lives on Account |
| Password hash | One-way fingerprint of a password; stored, never the password itself |
| Salt | Per-password random value stored with the hash; defeats precomputed lookup tables |
| Slow hash (Argon2/bcrypt) | Deliberately expensive hashing; makes offline guessing uneconomical |
| JWT | Signed `header.payload.signature` token: identity claims + `exp`, tamper-evident |
| Stateless token trade-off | No server session to check — and no instant revocation before expiry |
| Active-org derivation | Server derives person+org from token+assignments; client ids are hints only |
| 404-not-403 | Cross-tenant lookups answer "not found", hiding other tenants' existence |
| Dev bypass | "Act as" impersonation behind an env flag, off by default, server-checked |
| Trust audit | Per-endpoint forged-id attack tests proving the server derives authority itself |

**Next step:** the hands-on sequence — register/login + hashing + JWT, token-derived context, RBAC everywhere, switcher demotion, seeded demo logins — is in [`phase-15-real-auth.md`](phase-15-real-auth.md) §3–§5.
