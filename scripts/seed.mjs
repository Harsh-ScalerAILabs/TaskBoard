// Loads seed/taskboard-seed.sql into the local Docker database.
// Only for a freshly migrated database: refuses if it already has people, accounts, tasks or history,
// or if its migration version differs from the one the seed was exported at.
// Usage: pnpm db:up && pnpm db:migrate && pnpm db:seed
import { spawn } from 'node:child_process';
import { openSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const seed = resolve(root, 'seed/taskboard-seed.sql');
const database = process.env.SEED_DATABASE || 'taskboard'; // override only for checking a throwaway copy

const psql = (args, stdin = 'ignore') => new Promise((done, failed) => {
  const child = spawn('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'taskboard', '-d', database, '-X', '-At', '-v', 'ON_ERROR_STOP=1', ...args], { cwd: root, stdio: [stdin, 'pipe', 'inherit'] });
  const chunks = [];
  child.stdout.on('data', c => chunks.push(c));
  child.on('error', failed);
  child.on('close', code => code === 0 ? done(Buffer.concat(chunks).toString('utf8').trim()) : failed(Error(`psql exited with code ${code}`)));
});

const expected = readFileSync(seed, 'utf8').match(/^-- alembic_version: (\S+)$/m)?.[1];
const current = await psql(['-c', 'SELECT version_num FROM alembic_version']).catch(() => '');
if (!current) { console.error('The database has no migrations yet. Run `pnpm db:migrate` first.'); process.exit(1); }
if (expected && current !== expected) {
  console.error(`The seed was exported at migration ${expected}, but this database is at ${current}. Ask for a fresh export (pnpm db:seed:export).`);
  process.exit(1);
}
const existing = Number(await psql(['-c', 'SELECT (SELECT COUNT(*) FROM members)+(SELECT COUNT(*) FROM users)+(SELECT COUNT(*) FROM assignments)+(SELECT COUNT(*) FROM audit)']));
if (existing > 0) {
  console.error('This database already has data. The seed only loads into a fresh, empty database, so nothing was changed.');
  process.exit(1);
}
await psql(['-f', '-'], openSync(seed, 'r'));
console.log(await psql(['-c', "SELECT 'Loaded '||(SELECT COUNT(*) FROM members)||' people, '||(SELECT COUNT(*) FROM assignments)||' tasks and '||(SELECT COUNT(*) FROM teams)||' sections.'"]));
