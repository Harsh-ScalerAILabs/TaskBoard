# TaskBoard

## Stack and layout

- Python (FastAPI) backend in `backend/`, Next.js (React/TypeScript) frontend in `frontend/`,
  PostgreSQL. Use `uv` for Python and `pnpm` for the frontend. Do not substitute SQLite.
- Backend: routes in `app/routes` only map URLs to `app/controllers`; controllers stay thin and
  call `app/services`, where all business logic lives. Models are in `app/models`; schema changes
  go through a new Alembic migration in `backend/migrations/versions` (never edit an applied one).
- All API endpoints live under `/api/v1`. Errors are JSON `{"error": "<message>"}`.
- Frontend: route every API call through `frontend/src/lib/api.ts`. Screens live in
  `src/features/{auth,sheet,admin}`, shared UI in `src/components`. The `/api/v1/[...path]` route
  forwards requests to the API and turns the session cookie into a Bearer token.
- Styling: Tailwind CSS is available; the existing look lives in feature CSS files. Keep both
  themes (`[data-theme=dark|light]`) working and visually matched.

## Rules

- Never reset data, edit applied migrations, print secrets or change credentials.
- The server enforces every permission; the UI only hides what a person cannot do.
- Do not commit, push or open a pull request without explicit authorization.

## Local development

`pnpm db:up` starts PostgreSQL (127.0.0.1:55433), `pnpm db:migrate` applies migrations, and
`pnpm dev` starts the web app on localhost:3002 and the API on 127.0.0.1:8102. `pnpm kill` stops
this checkout's servers only. Never kill other projects' processes.

## Verification

Run `pnpm check:api`, `pnpm test:api`, `pnpm check:platform`, `pnpm test:platform` and
`pnpm build:platform`. API tests create and drop their own throwaway databases. Exercise changed
features end to end in a browser before calling them finished, and report skipped checks.
