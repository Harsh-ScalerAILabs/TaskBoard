<p align="center"><img src="frontend/public/assets/banner.png" alt="TaskBoard" width="640"></p>

# TaskBoard

A team allocation platform with a minimal dark spreadsheet interface. Node.js 24+. PostgreSQL 17 stores accounts, team membership, assignments, sessions and audit history: locally in Docker, and on AWS RDS when deployed (the same setup as Loop).

## Branding

Brand images live in `frontend/public/assets/` and are served by the web app:

| File | Used for |
| --- | --- |
| `banner.png` | Sign-in page and the top of this README |
| `logo-black.png` | App logo in light mode |
| `logo-white.png` | App logo in dark mode |
| `favicon.png`, `apple-touch-icon.png` | Browser tab and home-screen icon (white logo) |

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="frontend/public/assets/logo-white.png">
    <img src="frontend/public/assets/logo-black.png" alt="TaskBoard logo" width="64">
  </picture>
</p>

Anything placed under `frontend/public/` is served as-is by Next.js.

## Stack and layout

TaskBoard uses the same stack and layout as Loop:

| Folder | What it is |
| --- | --- |
| `backend/` | Python **FastAPI** API (`uv`, `ruff`, `pytest`). `app/routes` → `app/controllers` → `app/services`, with SQLAlchemy models in `app/models`, sign-in and sessions in `app/auth`, request guards in `app/middleware`, the Slack delivery worker in `app/slack`, and **Alembic** migrations in `migrations/`. All endpoints are under `/api/v1`. |
| `frontend/` | **Next.js** (React, TypeScript, Tailwind CSS, TanStack Query; `pnpm`). Pages in `src/app`, screens in `src/features/{auth,sheet,admin}`, shared UI in `src/components`, and every API call goes through `src/lib/api.ts`. `src/app/api/v1/[...path]` forwards browser requests to the API with the session as a Bearer token. |
| `compose.yaml` | Local PostgreSQL 17. |
| `scripts/` | Database backup and the dev-server stop script. |

## Run

Requires Docker, [uv](https://docs.astral.sh/uv/) and pnpm. Copy `backend/.env.example` to `backend/.env` (Google sign-in client ID and secret) and `frontend/.env.example` to `frontend/.env.local`, then:

```sh
pnpm db:up        # PostgreSQL 17 in Docker on 127.0.0.1:55433 (data kept in the taskboard_postgres volume)
pnpm db:migrate   # apply database migrations
pnpm dev          # web app on http://localhost:3002, API on http://127.0.0.1:8102
```

`pnpm dev:api` and `pnpm dev:platform` run either server on its own; `pnpm kill` stops this checkout's servers and leaves the database running; `pnpm db:down` stops the database and keeps its data.

Sign-in is Google only, restricted to `ALLOWED_DOMAIN` (default `scalerailabs.com`). In Google Cloud, the OAuth client needs `{PUBLIC_ORIGIN}/api/v1/auth/google/callback` as an authorized redirect URI (for local use, `http://localhost:3002/api/v1/auth/google/callback`). Open the app at that same address: `localhost` and `127.0.0.1` keep separate cookies.

A fresh database starts with Devs, QA, MultiRL, Evals, Platform, Enterprise Data, and Coding RL sections. This local workspace now contains a screenshot-derived partial import: 104 visible employees and 78 assignment cells for November 5, 2026. The interface is a single spreadsheet with category tabs, search, week navigation and an Add people button for admins. There is no sidebar, statistics area, group-header row or team creation. Sorting, export and account settings are under the ··· menu. Leads can edit names, emails and assignments within their own section; admins can move people using the Section field in the person editor. Double-click a name to select it, then press Cmd+B (Mac) or Ctrl+B to toggle persistent bold formatting. Press Enter or click the pencil to edit the person’s details.


## Access

Open **Admin dashboard → Access** to see permissions. Admins manage an explicit admin list: grant access to an existing account, create an admin account, or remove admin access. Everyone else is Non-admin by default; non-admins do not need a separate access entry. Non-admins can see their own account and permissions. The server rejects non-admin workspace writes, including requests from legacy lead accounts; users may still change their own password.

Non-admins can drag names to reorder rows and resize the table. Day columns always stay in calendar order. These preferences are stored per account in the current browser and never change shared task data. Admin row reordering still updates shared order.

## Spreadsheet controls

- Drag a column header’s right edge to resize its width, or a row’s bottom edge to resize its height. Handles appear on hover. Double-click a resize edge to reset its size. Dimensions are remembered per account in this browser. The names column remains pinned.

- Scroll horizontally within the grid to view wide task columns. Employee names stay pinned on the left.

- Admins can click + beside the category tabs to create a category.
- Add people opens a searchable multi-select list. Use Import from specialization to filter by the source category; selections are retained as you switch specializations. Select existing employees to move them into the chosen category, or choose New member to create a person. Tasks stay with existing people when they move.

- Use the Light/Dark button at the top to switch appearance. Your choice is remembered in this browser. Names have no A/B/C labels.

- Click the date range to open a calendar. Selecting a day displays its Monday–Sunday week.
- Click the star in a task cell to mark or unmark priority. Priority changes follow the same permissions as task edits, persist in the database, and queue a Slack notification showing the new priority.

- Saves run in order, preserving active-cell focus and newer typing while earlier requests finish. Failed saves stay in memory as unsaved cells; use “Save unsaved cells” to retry after reviewing the refreshed workspace. Closing the page with unsaved edits triggers a browser warning. Drafts are not persisted across browser reloads.
- Double-click a task cell to edit it. Single-click only selects; it does not enable typing. Enter or clicking away saves; Escape cancels. Single-click selects without changing text. Use `/`, `+`, or newlines to separate tasks.
- Search names, emails and tasks; switch section tabs; sort by name or task count from the ··· menu.
- Paste a tab/newline-delimited rectangle into a cell. The whole batch succeeds or fails together.
- Focus a cell, then drag its bottom-right corner to fill a rectangle, copying both its task and priority. Hold the pointer near the grid’s top/bottom or side edges to scroll automatically while dragging.
- In manual order with search cleared, drag a person's name to reorder. Use the person editor to change their section.
- Auto-group chooses the team with the most other members sharing a task on the edited date, within the same section. Ties and unassigned/leave values do not move people. For a multi-day paste, the last edited day determines membership. Only admins can edit tasks or move people; legacy lead accounts have non-admin access. Turn off auto-group to retain membership.
- Export downloads the currently filtered week as CSV. Formula-like values are escaped.

## Source sheet: read-only

The referenced Google Sheet is a source only. **No Google Sheets write integration exists in this repository.** All app edits affect the app's own PostgreSQL database. Because the connector requires reauthentication, the user-provided screenshots are used as an offline source. The local database contains 104 visible employees and 78 November 5 assignment cells. Rows 40–123 and other dates remain unimported. The first unlabelled section is mapped to Devs. The interface prominently labels this as a partial import. The snapshot is stored in ignored `data/screenshot-snapshot.json`; employee data is not included in source control. A full source import remains pending a complete readable export.

For a verified local JSON snapshot, run `node scripts/import-snapshot.js /path/to/snapshot.json`. It requires an empty workspace and imports atomically. Format:

```json
{"source":"read-only sheet snapshot, date and range","members":[{"name":"Employee name","email":"","section":"Devs","team":"Devs","assignments":{"2026-11-05":"Task A / Task B"}}]}
```

## Validation

```sh
pnpm check:api       # ruff lint and format
pnpm test:api        # pytest: API, permissions, domain rules, Slack delivery
pnpm check:platform  # TypeScript, ESLint, Prettier
pnpm build:platform  # production build of the web app
```

API tests cover permissions, sessions, atomic multi-cell changes, optimistic concurrency, audit redaction, password rotation, session revocation, last-admin protection, removed team-creation endpoints, cross-team ordering, calendar validation, task counting and automatic grouping. API tests need the Docker database running (`pnpm db:up`): each test creates its own throwaway Postgres database and drops it afterwards. They call the FastAPI app in-process without opening a network port.

## Deployment status and remaining work

The deployment setup (`infra/`, root `Dockerfile`) still describes the previous single Node.js server and has not been updated for the FastAPI + Next.js stack.

This is an initial implementation, not a production-certified deployment. Local server binding is denied in the current execution sandbox; browser interactions and responsive rendering still need runtime verification. Computer-use inspection was also denied because OS permissions are not granted. The full employee import remains pending. Git initialization is also blocked by the workspace's `.git` write policy.

Before team rollout: add account recovery and disabling; add a reviewed import UI; expand integration coverage for drag-fill and auto-group; set up the AWS deployment (EC2 app server + RDS PostgreSQL). Writers are serialised by a row lock on the workspace revision, and the Slack queue claims jobs with `SKIP LOCKED`, so more than one app server can safely share the same database.

## Backups and recovery

Back up the local Docker database:

```sh
pnpm backup /absolute/path/to/new-backup.dump
```

This runs `pg_dump` inside the database container, checks that the archive can be read with `pg_restore --list`, and refuses to overwrite an existing file. The backup contains employee data and session tokens, and is written with owner-only permissions. Restore with `pg_restore --clean --no-owner -d taskboard` into a stopped app's database. Deployed databases use RDS automated backups and snapshots instead.

## Slack task-change notifications

Every committed assignment change queues a private Slack message for that person, matched by their employee email. The message contains the assignment date, previous task, new task, priority status and editor. Changing priority alone also queues a notification. New assignments and cleared assignments count as changes. Saving the same value, rejected edits and initial data imports do not send messages. A bulk paste/fill creates one notification per changed person/date.

To enable delivery:

1. Create/install a Slack app in the employees’ workspace with bot scopes `users:read.email`, `im:write`, and `chat:write` (include `users:read` if required by your app’s email-scope configuration). Reinstall the app after changing scopes.
2. Set its Bot User OAuth Token as `SLACK_BOT_TOKEN` in `backend/.env` (or the API's environment). Keep it in a secret manager or your local shell environment, never in source code or chat.
3. Set `SLACK_SEND_ENABLED=1` (sending is off by default, even with a token) and, to limit who can be messaged, `SLACK_ALLOWED_RECIPIENTS` to a comma-separated list of emails; anyone else's change is marked blocked as `recipient_not_allowed` and Slack is never contacted for them. Restart the API. Open **Admin dashboard → Activity** to see connection configuration, pending/sent/blocked/failed counts, and recent delivery statuses.
4. Ensure each employee’s email exactly matches their Slack account email. Use the pencil beside a person’s name to correct it. For a blocked notification, correct the email or Slack configuration and click Retry. Retry uses the employee’s current email.

The current environment has no Slack bot token, so live delivery has not been verified. Queued notifications remain in the database while Slack is unconfigured and are delivered once the server starts with a token. They include changes made before connection; the initial screenshot import is not broadcast.

The worker runs with the server and retries transient errors with backoff, respecting Slack rate-limit delays. Eight failed attempts mark a message failed for admin retry. Missing emails and unavailable Slack users are blocked with a visible reason. A delivery lease prevents concurrent sends; a crash or timeout after Slack accepts a message may still cause a duplicate on retry (at-least-once delivery). Sent confirms Slack API acceptance, not that a person read the message or enabled push notifications. Backups preserve the queue, so inspect it before enabling a restored server to avoid replaying old pending messages.

### `/taskboard` command

`/taskboard` replies privately (only the person who ran it sees it) with their tasks for today. `/taskboard tomorrow`, `/taskboard yesterday` and `/taskboard 2026-11-30` work too. Each category the person appears in is listed; leave and empty days are shown as such. People not on `SLACK_ALLOWED_RECIPIENTS` get "TaskBoard isn't enabled for you yet." and nothing else. It never posts in a channel.

It uses Socket Mode (an outbound connection from the API), so no public URL is needed. To set it up in the Slack app (api.slack.com/apps → TaskBoard):

1. **Socket Mode** → turn on **Enable Socket Mode**. When asked, create an app-level token with the `connections:write` scope, and put it in `backend/.env` as `SLACK_APP_TOKEN=xapp-…`.
2. **Slash Commands** → **Create New Command**: command `/taskboard`, short description "Your TaskBoard tasks", usage hint `[today | tomorrow | YYYY-MM-DD]`. With Socket Mode on, no request URL is needed.
3. **Install App** → **Reinstall to Workspace** and allow the new permission (`commands`).
4. Restart the API (`pnpm dev`). The command connects only when `SLACK_SEND_ENABLED=1`, `SLACK_BOT_TOKEN` and `SLACK_APP_TOKEN` are all set.

API references: [email lookup](https://docs.slack.dev/reference/methods/users.lookupByEmail/), [open a DM](https://docs.slack.dev/reference/methods/conversations.open/), [send a message](https://docs.slack.dev/reference/methods/chat.postMessage/).
