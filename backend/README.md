# TaskBoard API

FastAPI owns accounts, sessions, permissions and every change to the weekly sheet.
PostgreSQL stores the sheet, people, categories and history. The Next.js frontend
forwards Google sign-in to this API and sends the browser's session token as an
`Authorization: Bearer` header; the API checks it against the database on every request.

## Code layout

```text
app/
  controllers/   Request handlers: take the body and account, call a service
  middleware/    Origin checks, the signed-in account, and the shared error responses
  models/        PostgreSQL table definitions, grouped by feature
  routes/        URL and HTTP method registration (all under /api/v1)
  services/      Business rules: the sheet, members, categories, admin pages
  auth/          Sessions, Google and password sign-in, permissions, first admin
  slack/         Task-change DMs: queueing, the Slack client and the delivery worker
  utils/         Request value checks and JSON records
  config.py      Environment settings
  database.py    Database connection and transaction lifecycle
  schemas.py     Request body parsing
  migrate.py     Applies Alembic migrations (also run at startup)
  main.py        Application startup and registration
```

For example, saving a cell sends `POST /api/v1/cells`. `middleware/security.py`
rejects foreign origins, `routes/workspace.py` selects `controllers/workspace.py`,
whose dependencies parse the JSON body and resolve the account. The controller runs
`services/sheet.save_cells` inside `services/workspace.mutate`, which locks the
workspace revision, checks permissions, records the change in the audit log and bumps
the revision. The transaction commits before the response is sent, so a failed write
leaves nothing behind.

Every write sends the `revision` it last read; a stale one is refused with 409 so two
people never overwrite each other silently. Errors are JSON `{"error": "<message>"}`.

## Local development

From the repository root:

```sh
pnpm db:up        # PostgreSQL 17 in Docker on 127.0.0.1:55433
pnpm db:migrate   # alembic upgrade head (the API also migrates when it starts)
pnpm dev:api      # http://127.0.0.1:8102
```

Or from `backend/`: `uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8102`.
Copy `.env.example` to `.env` and fill in the Google sign-in client. Set
`DATABASE_MIGRATE=off` to skip the startup migration.

## Checks

```sh
uv run ruff check . && uv run ruff format --check .
uv run pytest
```

Tests create a throwaway database on the local Docker PostgreSQL for each test and
drop it afterwards; they never touch the `taskboard` database. Set `TEST_DATABASE_URL`
to use another server.

## Migrations

`migrations/versions/0001_baseline.py` is the schema the original Node server built.
Every statement in it is idempotent, so it upgrades an empty database and adopts an
existing one without changing its data. Add later changes as new numbered revisions.
