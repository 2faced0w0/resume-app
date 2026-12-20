# Mavericks Resume Management

Requirements: `.claude/prds/`. Implementation plan and progress: `.claude/plans/`.

## Local setup

Needs Node 22.12 or later and Docker.

```powershell
npm install
Copy-Item .env.example .env
docker compose up -d
npm run db:migrate
npm run db:seed-admin -- admin@mavericks.test "Local Admin"
npm run dev:api
```

In a second terminal:

```powershell
npm run dev:web
```

In local mode the seed command also adds clearly marked placeholder consent and NDA text where none exists.

### Staff sign-in (Clerk, local only)

1. Create a Clerk development instance and put `CLERK_SECRET_KEY` and `CLERK_PUBLISHABLE_KEY` in `.env`.
2. In Clerk, set sign-up to restricted (invite only).
3. Create the Clerk user with the same email as the one registered here (for the first admin, the address given to `db:seed-admin`).
4. Restart the API and open http://localhost:5180/staff/sign-in.

| Service | Address |
|---|---|
| Web application | http://localhost:5180 |
| API | http://127.0.0.1:3100/api/health |
| PostgreSQL | localhost:5442 |
| Mailpit inbox | http://localhost:8035 |

## Checks

```powershell
npm run lint
npm run typecheck
npm run test:coverage
npm run test:e2e
npm audit
```

The browser journeys need the Docker services and Microsoft Edge (set `E2E_BROWSER_CHANNEL=chrome` to use Chrome). They run on ports 3101 and 5181 with their own `mavericks_e2e_test` database, and their mail also lands in Mailpit.

Tests use a separate `mavericks_test` database in the same local PostgreSQL.

## Design

The views, colour tokens, themes and surface rules of the web app are described in [apps/web/DESIGN.md](apps/web/DESIGN.md).

## Roles

| Role | Can do |
|---|---|
| Training Manager (`admin` in code and addresses) | Everything: people, batches, consent and NDA text, audit log, and all candidates |
| Coordinator (this is the execution team) | View candidates in every batch; invite, resend and revoke only in assigned batches |
| Candidate | Their own account |

## Rules the code enforces

- A route with no declared access rule is refused.
- Clerk is accepted only when `APP_MODE=local`.
- The audit log is append only.
- Staff sessions end after 30 minutes without use, and after 4 hours at most. Disabling someone in the corporate directory does not end a session already open, so disable them under People too.
- State-changing requests need the web app's origin and, when signed in, a CSRF token.
