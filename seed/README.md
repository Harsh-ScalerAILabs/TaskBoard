# Seed data

`taskboard-seed.sql` is a copy of the shared TaskBoard workspace: sections, people, posts, types,
weekly tasks, priorities, settings, and the activity and Slack history. It contains real employee
names and emails, so keep this repository private.

It does **not** contain sign-in sessions or passwords. Every account is Google-only, so sign in
with your Scaler AI Labs Google account.

## Load it

Into a fresh local database:

```sh
pnpm db:up
pnpm db:migrate
pnpm db:seed
```

`pnpm db:seed` only loads into an empty, freshly migrated database. If your database already has
people, accounts, tasks or history it stops without changing anything. It also stops if your
migrations are at a different version than the seed. Ask for a fresh export in that case.

The seed never messages anyone. Every Slack notification in it is already sent, blocked or
ignored, and the export marks any unsent message (pending or held) as ignored.

## Refresh it

From a machine with the up-to-date local database:

```sh
pnpm db:seed:export
```

This rewrites `taskboard-seed.sql`. It only reads the database. Sessions are left out,
passwords are replaced with an unusable placeholder, and unsent Slack messages are exported as
ignored.
