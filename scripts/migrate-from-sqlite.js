// One-time copy of the old SQLite database into PostgreSQL, keeping every id.
// Usage: node --env-file-if-exists=.env scripts/migrate-from-sqlite.js [data/tracker.sqlite]
// Refuses to run unless the Postgres database is empty, so it can never overwrite real data.
import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import { openDb } from '../src/db.js';

const source=process.argv[2]||'data/tracker.sqlite';
if(!existsSync(source))throw Error(`SQLite database not found: ${source}`);
const lite=new DatabaseSync(source,{readOnly:true});
const db=await openDb();
const liteTables=new Set(lite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t=>t.name));
const rows=(table,order='')=>liteTables.has(table)?lite.prepare(`SELECT * FROM ${table} ${order}`).all().map(r=>({...r})):[];
const insert=async(table,row)=>{
 const columns=Object.keys(row);
 await db.prepare(`INSERT INTO ${table}(${columns.join(',')}) VALUES(${columns.map(()=>'?').join(',')})`).run(...columns.map(c=>row[c]));
};
try{
 if((await db.prepare('SELECT COUNT(*) AS n FROM members').get()).n||(await db.prepare('SELECT COUNT(*) AS n FROM users').get()).n)
  throw Error('The Postgres database already has data. Migration only runs into an empty database.');
 const counts={};
 await db.transaction(async()=>{
  // Fresh databases are seeded with default categories and posts; replace them with the real ones.
  await db.exec('DELETE FROM teams; DELETE FROM designations;');
  for(const table of ['teams','designations']){for(const row of rows(table,'ORDER BY id'))await insert(table,row);counts[table]=rows(table).length;}
  const members=rows('members','ORDER BY id');
  // copyOf points at other members, so link copies after every row exists.
  for(const m of members)await insert('members',{...m,copyOf:null});
  for(const m of members)if(m.copyOf!=null)await db.prepare('UPDATE members SET copyOf=? WHERE id=?').run(m.copyOf,m.id);
  counts.members=members.length;
  for(const table of ['assignments','priorities','users','sessions'])for(const row of rows(table))await insert(table,row);
  for(const row of rows('audit','ORDER BY id'))await insert('audit',row);
  for(const row of rows('notifications','ORDER BY rowid'))await insert('notifications',row); // seq follows the old insertion order
  for(const table of ['assignments','priorities','users','sessions','audit','notifications'])counts[table]=rows(table).length;
  for(const row of rows('meta'))await db.prepare('INSERT INTO meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(row.key,row.value);
  // Move identity counters past the copied ids so new rows don't collide.
  for(const table of ['teams','designations','members','users','audit'])
   await db.exec(`SELECT setval(pg_get_serial_sequence('${table}','id'),COALESCE((SELECT MAX(id) FROM ${table}),1),(SELECT MAX(id) FROM ${table}) IS NOT NULL)`);
 });
 for(const [table,expected] of Object.entries(counts)){
  const actual=(await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).n;
  if(actual!==expected)throw Error(`Row count mismatch in ${table}: SQLite ${expected}, Postgres ${actual}`);
 }
 console.log('Copied into Postgres:',Object.entries(counts).map(([t,n])=>`${t} ${n}`).join(', '));
 console.log(`The SQLite file was not modified: ${source}`);
}finally{lite.close();await db.close();}
