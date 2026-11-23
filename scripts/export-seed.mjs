// Writes the local Docker database's workspace data to seed/taskboard-seed.sql so teammates can
// load the same data with `pnpm db:seed`. Read-only against the database.
// Left out on purpose: sessions (live sign-in tokens) and alembic_version (set by migrations).
// Account passwords are scrubbed: every account becomes Google-only with an unusable hash.
// Unsent Slack messages (pending, sending, held) are exported as ignored so a copy never sends them.
// Usage: pnpm db:seed:export
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = resolve(root, 'seed/taskboard-seed.sql');

const psql = sql => new Promise((done, failed) => {
  const child = spawn('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'taskboard', '-d', 'taskboard', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', sql], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
  const chunks = [];
  child.stdout.on('data', c => chunks.push(c));
  child.on('error', failed);
  child.on('close', code => code === 0 ? done(Buffer.concat(chunks).toString('utf8')) : failed(Error(`psql exited with code ${code}`)));
});
const lines = text => text.split('\n').filter(Boolean);
const ident = name => `"${name.replaceAll('"', '""')}"`;

// Parents before children so foreign keys hold while loading.
const ORDER = ['teams', 'designations', 'employment_types', 'users', 'members', 'category_editors', 'assignments', 'priorities', 'notifications', 'audit', 'meta', 'workspace_settings'];
const SKIP = new Set(['sessions', 'alembic_version']);
const ROW_ORDER = { members: 'copyof IS NOT NULL, id' }; // originals before their copies (self reference)

const tables = lines(await psql("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1")).filter(t => !SKIP.has(t));
const unknown = tables.filter(t => !ORDER.includes(t));
if (unknown.length) {
  console.error(`New table(s) not covered by the seed: ${unknown.join(', ')}. Add them to ORDER in scripts/export-seed.mjs.`);
  process.exit(1);
}
const version = (await psql('SELECT version_num FROM alembic_version')).trim();

let sql = `-- TaskBoard seed data, exported from a local database by scripts/export-seed.mjs.
-- Contains real employee names and emails: keep this repository private.
-- No sessions or passwords are included; sign in with Google.
-- Load with: pnpm db:seed (into a freshly migrated, empty database only).
-- alembic_version: ${version}
\\set ON_ERROR_STOP on
BEGIN;
-- Replaces only the defaults that migrations insert; pnpm db:seed refuses to run if real data exists.
TRUNCATE ${ORDER.filter(t => tables.includes(t)).map(ident).join(', ')} RESTART IDENTITY CASCADE;
`;
const counts = {};
for (const table of ORDER.filter(t => tables.includes(t))) {
  const columns = lines(await psql(`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='${table}' ORDER BY ordinal_position`));
  const select = columns.map(c => {
    if (table === 'users' && c === 'salt') return `'google'::text AS salt`;
    if (table === 'users' && c === 'hash') return `'${randomBytes(32).toString('hex')}'::text AS hash`;
    // A seeded copy must never message real people: unsent Slack messages are marked ignored.
    if (table === 'notifications' && c === 'status') return `CASE WHEN status IN ('pending','sending','held') THEN 'ignored' ELSE status END AS status`;
    return ident(c);
  }).join(', ');
  const order = ROW_ORDER[table] || '1';
  const rows = await psql(`COPY (SELECT ${select} FROM ${ident(table)} ORDER BY ${order}) TO STDOUT`);
  counts[table] = lines(rows).length;
  sql += `\nCOPY ${ident(table)} (${columns.map(ident).join(', ')}) FROM stdin;\n${rows}\\.\n`;
}
// Move identity sequences past the loaded ids so new rows get fresh ones.
const identities = lines(await psql("SELECT table_name||'|'||column_name FROM information_schema.columns WHERE table_schema='public' AND (is_identity='YES' OR column_default LIKE 'nextval%') ORDER BY 1"))
  .map(l => l.split('|')).filter(([t]) => tables.includes(t));
sql += '\n';
for (const [t, c] of identities) sql += `SELECT setval(pg_get_serial_sequence('${t}', '${c}'), COALESCE((SELECT MAX(${ident(c)}) FROM ${ident(t)}), 0) + 1, false);\n`;
sql += 'COMMIT;\n';

mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, sql);
console.log(`Wrote ${target} (migration ${version})`);
for (const [t, n] of Object.entries(counts)) console.log(`  ${t.padEnd(18)} ${n}`);
