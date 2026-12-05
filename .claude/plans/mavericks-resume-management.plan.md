# Plan: Mavericks Resume Management - Secure Access

**Source PRD**: .claude/prds/mavericks-resume-management.prd.md
**Selected Milestone**: 1 - Secure access
**Complexity**: Large (new project plus authentication)
**Estimate**: about 11-15 developer-days, a rough figure with no team velocity behind it
**Revision**: 3 - candidate login built into the application; Clerk for local staff sign-in only

## Summary

Build the project foundation and every way into the application: staff sign-in, invitation-only candidate onboarding (consent and NDA, password setup, login) and role-based access. Candidates use an email and password login that the application manages, identical locally and hosted. Staff sign in through Clerk locally and through Microsoft Entra ID when hosted. The profile builder, resume upload, training uploads and dashboards belong to later milestones; after first login a candidate sees a placeholder page.

## Progress (4 December 2026)

| Tasks | Status | Notes |
|---|---|---|
| 1-3 | Done | Foundation, data model, audit, sessions, access policy |
| 4 | Done locally | Both adapters tested against stand-ins; Clerk staff sign-in confirmed live; Entra ID still needs a real tenant |
| 5 | Done | Staff, roles, batches, disable and enable, audit view |
| 6 | Done | Single and Excel bulk invite, resend, revoke, delivery status; delivery checked against Mailpit |
| 7 | Done | Versioned consent and NDA, accept or decline, coordinator told on decline, password setup |
| 8 | Done | Candidate sign-in, forgotten password, reacceptance, rate limits on candidate and staff sign-in |
| 9 | Done, one check outstanding | Web screens for all of the above; a manual screen-reader pass is not done |
| 10 | Done; fixes not independently re-reviewed | 12 Playwright journeys, account-creation probes, security self-review with fixes, dependency audit clean |

176 unit, API and component tests and 12 browser journeys pass, with lint and type check clean; statement coverage 93.4%, branch coverage 85.4%. The web build succeeds and `npm audit` reports no findings. In a browser against the test database, onboarding through candidate sign-in and sign-out worked, and an invitation was sent from the staff screen (using an injected test session). Automated accessibility checks found no violations on the staff list and admin screens at 1280px and 320px, or on the sign-in, recovery and error screens at 1280px. Nothing is committed. An independent security review found 2 high and 5 medium issues; both high and four medium are fixed, each with a failing test first, and the fifth (M5) is narrowed by shorter staff sessions. The fixes have not been independently re-reviewed, and no separate code-quality review has run.

- The Entra redirect address must be on the web application's origin.
- Hosting must serve the web build and `/api` from one origin, return `index.html` for application paths, and set a Content Security Policy.
- Zod schemas are not shared with the web app; the screens use browser validation and the API remains the authority.

Carried forward:
- `npm audit` findings are cleared by version overrides in `package.json` (`deepmerge-ts`, `effect`, `@stablelib/ed25519`, `uuid` under `exceljs`); remove each once its parent package catches up.
- The audit trigger blocks update and delete, not truncation by a database owner; restrict the application's database role before hosting.
- Rate limits are held in memory per process; when hosting, set `TRUSTED_PROXY` to the real proxy and share the counters if more than one instance runs.
- Bulk invitations are sent one by one within the request; queue them before using Outlook.
- Local ports: API 3100, web 5180, PostgreSQL 5442, Mailpit 1035 and 8035.

## Security Review (task 10, self-review)

No critical findings. Fixed, each with a failing test first:

| Severity | Finding | Fix |
|---|---|---|
| High (hosted only) | Entra sign-in matched staff by the `email` claim, which directory account editors can change | Match on `preferred_username` only |
| Medium | Hosted mode accepted `http` web and redirect addresses | HTTPS required |
| Low | API responses could be cached or content-sniffed | `no-store` and `nosniff` headers |

Open, to settle before hosting (besides the items carried forward above):

| Severity | Finding |
|---|---|
| Medium | Confirm in the real tenant that staff addresses equal `preferred_username`, and how guest accounts appear |
| Medium | A staff account bound to a Clerk identity cannot sign in through Entra until the binding is cleared; there is no screen or script for that |
| Low | Server logs include the Entra callback address with its one-time code, and mail errors may include a recipient address |
| Low | Five wrong passwords lock a candidate out for 15 minutes, which another person can trigger |
| Low | Onboarding and password-reset link routes have no rate limit (tokens are 256-bit) |
| Low | Clerk does not require a second factor for staff (local development only) |

Account creation: only invitation and staff registration create users. Tests list every route open without a session; Clerk sign-up reads back as restricted.

## Independent Security Review (4 December 2026)

No critical findings. This replaces the self-review ratings above for Excel uploads (now high) and candidate lockout (now medium).

| ID | Severity | Finding | Evidence | Fix direction |
|---|---|---|---|---|
| H1 | High | An .xlsx of about 6 KB with a very large cell range stalls or exhausts the API (`invitation-import.ts`); the row limit runs only after parsing | Reproduced | Parse in a worker with memory and time limits, cap unpacked bytes, skip range elements |
| H2 | High when hosted | Behind a proxy every user shares one rate-limit bucket; successful sign-ins and campus NAT use it up too | Shared bucket reproduced; hosted layout inferred | Trusted proxy setting, count failures, separate sign-in and recovery budgets |
| M1 | Medium | A multi-tenant Entra issuer is accepted and the tenant is never compared | Code and library read | Require a tenant-specific issuer, compare `tid`, refuse guests |
| M2 | Medium | 60 cross-site requests to the Entra callback block staff sign-in for an address | Limit reproduced | Check the state cookie before counting |
| M3 | Medium | A candidate can be kept locked out; a password reset does not lift it | Code read | Clear the counter on reset, delay by account and address |
| M4 | Medium | A sign-in with the old password can survive a concurrent reset | Reproduced (4 of 12) | Revoke inside the reset transaction and re-check the credential when creating a session |
| M5 | Medium | Disabling the corporate account does not end an app session (WF-4 criterion unmet) | Code and PRD read | Shorter staff sessions with idle timeout, or a provider status check; needs a decision |

Low: more than one live reset token (reproduced); repeat accept or decline writes unlimited rows and duplicate mail (reproduced); resend racing activation leaves an inconsistent state (reproduced, 2 of 15); two identities can bind one staff account concurrently (reproduced); a NUL byte in the sign-in email returns 500 (reproduced); disabling does not void links; import preview reveals whether an email is registered; names may carry URLs or newlines into mail; no TLS requirement for SMTP or database when hosted; Clerk guard relies on `APP_MODE` alone; no HSTS, framing policy or `__Host-` cookie prefix; security refusals are not audited and the audit view has no paging.

### Status after fixes (4 December 2026)

| ID | Status | What changed | What remains |
|---|---|---|---|
| H1 | Fixed | Parsing runs in a worker thread, one file at a time, with a 10 second and 256 MB limit; unpacked size capped at 10 MB; validation, merge and conditional-format ranges are skipped | Nothing known |
| H2 | Fixed | `TRUSTED_PROXY` is required when hosted; only failed sign-ins count against an address; sign-in and recovery have separate budgets | Counters are per process; 100 failures or recovery requests in 15 minutes from one shared address still block it |
| M1 | Fixed | `ENTRA_TENANT_ID` is required, the issuer must name it, tokens from other tenants and guests are refused | Confirm guest claims against the real tenant |
| M2 | Fixed | Callbacks count only when their state matches this browser's sign-in | Nothing known |
| M3 | Fixed | Five failures lock one account from one address; 50 across addresses lock the account; a password reset lifts both | An attacker using ten or more addresses can lock it again; reset mail requests can still be used up |
| M4 | Fixed | Sessions are revoked inside the reset; sign-in opens a session only if the checked password is still current | Nothing known |
| M5 | Narrowed (shorter sessions chosen, 5 December) | Staff sessions end after 30 minutes without use and 4 hours at most; candidate sessions stay at 8 hours | Someone disabled only in the corporate directory keeps an open session for up to 4 hours; disable them in this application too. The WF-4 criterion is met only within that window |

The low findings above are still open.

## Role Merge (5 December 2026)

The execution team and batch coordinators are one role, `coordinator`; `admin` is shown as "Training Manager". Decided by the project owner: coordinators view candidates in every batch and invite only into assigned batches. Migration `20261205120000_merge_execution_role` converts existing execution assignments, assigns nobody to a batch and records each change in the audit log. This widens what an existing coordinator can read, to every candidate's name, email and status.

Security review (security-reviewer agent): no critical, high or medium findings. Three low findings fixed: the migration now drops batch assignments held without the coordinator role and locks the role tables; assigning a coordinator can no longer race with removing the role; only people who still hold the role are told about a decline. Checks after the fixes: 187 tests and 13 browser journeys pass.

Open: `npm audit` reports 6 moderate findings from a new `glob` advisory under `exceljs`; no dependency changed in this work.

## Requirements Covered

| PRD item | In this milestone |
|---|---|
| AC-1 to AC-7 | All; staff SSO verified with Clerk locally |
| WF-4 Coordinator SSO | Role handling now; Entra ID adapter tested against a real tenant only once registered |
| WF-5 No open signup | All |
| WF-6 Invite-only onboarding | Up to first login (state "Profile in progress") |
| AU-1 Audit log | Sign-ins, invitations, access changes, with an admin view |

## Confirmed Inputs

- No public signup.
- Click acceptance of consent and NDA is sufficient; Hexaware provides the text.
- Coordinators and Training Managers use SSO.
- Candidates sign in with email and password; not through Clerk.
- Clerk may be used only in local development mode.
- Email outside local development goes through Outlook.
- Candidates upload their own existing resumes (milestone 2).

## Assumptions

| Assumption | Used for now |
|---|---|
| Local staff accounts are Clerk test accounts created by an administrator | Entra ID replaces Clerk when hosted |
| Local email is caught by a test inbox (Mailpit) and reaches no real address | A real SMTP account can be configured if needed |
| "Outlook" means a Microsoft 365 mailbox | Sent through Microsoft Graph, added with hosting |
| Consent and NDA text not yet received | Marked placeholders |
| Hosting is undecided | Docker Compose locally |

## Design Decisions

| Area | Decision |
|---|---|
| Layout | npm workspaces: `apps/web` (React, Vite), `apps/api` (Node, Fastify), `packages/shared` |
| Data | PostgreSQL with Prisma migrations |
| Validation | Zod schemas shared by web and API |
| Staff identity | One interface, two adapters: Clerk (local) and Entra ID over OpenID Connect (hosted). Roles are held in our database |
| Clerk guard | The application refuses to start with the Clerk adapter outside local development mode |
| Candidate passwords | Hashed with Argon2id; never sent to Clerk |
| Sessions | Server-side candidate sessions in PostgreSQL; HttpOnly, Secure, SameSite cookie; CSRF protection |
| Links | Random 32-byte tokens; only the hash is stored; single use; expiry (invite 7 days, reset 30 minutes) |
| Email scanners | Opening a link never consumes it; it is consumed when the password is set |
| Email | One interface: SMTP to Mailpit locally, Outlook when hosted |
| Access control | Deny by default; one policy module checks role, batch ownership and onboarding state |
| First admin | Command-line seed script; no web path creates a staff account |

## Data Model (milestone 1)

| Entity | Key fields |
|---|---|
| User | email, name, type (staff or candidate), status, password hash (candidates only), identity subject (staff only) |
| RoleAssignment | user, role (admin = Training Manager, coordinator) |
| Batch | code, name |
| BatchCoordinator | batch, user |
| CandidateEnrolment | user, batch, candidate ID, onboarding state |
| Invitation | candidate, token hash, expires, consumed, revoked, delivery status |
| LegalDocument | kind (consent, NDA), version, body, published date |
| Acceptance | candidate, document version, decision, timestamp |
| Session, PasswordResetToken | candidate session and reset handling |
| AuditEvent | actor, action, target, time (append only) |

## Patterns to Mirror

None. The folder holds no code yet. Task 1 sets the conventions.

## Files to Change

| File | Action | Why |
|---|---|---|
| `package.json`, `tsconfig.base.json`, `.gitignore`, `.env.example`, `README.md` | CREATE | Workspace foundation |
| `docker-compose.yml` | CREATE | PostgreSQL and Mailpit |
| `packages/shared/src/` | CREATE | Roles, states, request schemas |
| `apps/api/prisma/` | CREATE | Schema, migrations, seed |
| `apps/api/src/modules/{auth,invitations,onboarding,users,batches,audit}/` | CREATE | One folder per feature |
| `apps/api/src/platform/{config,identity,email,sessions,policy,errors}/` | CREATE | Cross-cutting services |
| `apps/web/src/features/{sign-in,onboarding,invitations,admin}/` | CREATE | Screens |
| `e2e/` | CREATE | Playwright journeys |

## Tasks

Every task is test-first: write the failing test, make it pass, then tidy.

### Task 1: Foundation
- **Action**: `git init`; workspaces; TypeScript strict mode; lint and format; Vitest; Docker Compose; startup check for required environment variables; one error and response format; logs without personal data or tokens.
- **Validate**: `docker compose up -d`, `npm run lint`, `npm run typecheck`, `npm test`

### Task 2: Data model and audit
- **Action**: schema and first migration; admin seed script; append-only audit service.
- **Validate**: `npm run db:migrate`, integration tests for constraints and audit writes

### Task 3: Sessions and access policy
- **Action**: candidate session store, cookies, CSRF; deny-by-default policy for role, batch and onboarding state.
- **Validate**: table-driven tests for every role against every route, including another coordinator's batch

### Task 4: Staff sign-in (WF-4)
- **Action**: identity interface with a test double; Clerk adapter; Entra ID adapter against a mock provider in tests; refuse accounts without a role and show how to request access; no password fallback; startup guard for Clerk.
- **Validate**: integration tests for both adapters; startup fails with Clerk outside local development mode

### Task 5: Admin and batches (AC-7)
- **Action**: register staff and assign roles; batches and coordinators; disable and re-enable, ending access at once; audit log view.
- **Validate**: integration tests; a disabled user's next request is rejected

### Task 6: Invitations and email (AC-4, AC-5)
- **Action**: email interface with SMTP sender; invite one or bulk from Excel with preview and row errors; resend (voids the old link); revoke; delivery status as reported by the mail server; refuse duplicates.
- **Validate**: tests for expired, reused, revoked and superseded links; email checked in Mailpit

### Task 7: Consent, NDA and activation (WF-6)
- **Action**: versioned documents with admin publishing; click to accept or decline; coordinator emailed on decline; password setup blocked until both are accepted; then the login page; resume at the first incomplete step.
- **Validate**: state-transition tests for in-scope PRD states; a direct API call to set a password before acceptance fails

### Task 8: Candidate login and recovery
- **Action**: login, logout, forgotten password; throttling per account and address; identical responses for known and unknown emails; reacceptance when a document version changes.
- **Validate**: tests for throttling, reset-link reuse and response equality

### Task 9: Web screens
- **Action**: staff sign-in, candidate login, onboarding steps, invitation management, admin screens, placeholder home; no signup route.
- **Validate**: component tests; keyboard and screen-reader checks against WCAG 2.2 AA

### Task 10: End-to-end and security review
- **Action**: Playwright journeys (staff invite; candidate accept to login; decline; expired link); probe every account-creation path, including Clerk's own (invite-only mode on); security review and dependency audit.
- **Validate**: `npm run test:e2e`, `npm run test:coverage` (80% or more), `npm audit`

## Order

1 to 8 in sequence, with screens (task 9) built alongside tasks 4 to 8, then 10.

## Validation

These scripts are created in task 1.

```bash
docker compose up -d
npm run lint
npm run typecheck
npm run db:migrate
npm run test:coverage
npm run test:e2e
npm audit
```

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| A flaw in our candidate password handling | Medium | Proven libraries, throttling, security review before pilot |
| Entra ID or Outlook app registration is slow | High | Request early; mock provider and test inbox until then |
| Entra ID behaves differently from Clerk | Medium | Both adapters tested against one contract; real-tenant test before pilot |
| Outlook blocks or throttles bulk invitations | Medium | Queue sending, show status, confirm mailbox limits |
| Legal text arrives late | Medium | Versioned placeholder documents |
| Hostile or malformed Excel files in bulk invite | Medium | Size and row limits, strict parsing, preview |

## Needed From You

- A Clerk development instance with its keys placed in `.env` (needed at task 4).
- The Hexaware consent and NDA text when available.
- Before hosting: Entra ID app registration and the Outlook sender mailbox.

## Not in This Milestone

Profile builder, resume upload and generation, training uploads and catalogue, update-request emails, search and downloads, dashboards, Outlook sender, real-tenant Entra ID verification, production deployment.

## Acceptance

- [ ] All tasks complete
- [ ] WF-5 and in-scope WF-4 and WF-6 acceptance criteria in the PRD pass
- [ ] Validation passes with 80% or more coverage
- [ ] Security review has no open critical or high findings
- [ ] Outstanding assumptions recorded before any pilot
