// Copies every row from one Postgres database into another, empty one, keeping all ids.
// Used once to move local data into RDS. The source is never modified.
//
// Usage: SOURCE_DATABASE_URL=... TARGET_DATABASE_URL=... node scripts/copy-database.js
// The target uses the DATABASE_SSL / DATABASE_CA_FILE / DATABASE_SSL_SERVERNAME settings;
// the source (local Docker) connects without TLS. Use the target's migration login.
import { openDb } from '../src/db.js';

const sourceUrl=process.env.SOURCE_DATABASE_URL,targetUrl=process.env.TARGET_DATABASE_URL;
if(!sourceUrl||!targetUrl)throw Error('Set SOURCE_DATABASE_URL and TARGET_DATABASE_URL.');
const source=await openDb(sourceUrl,{migrate:false,ssl:false});
const target=await openDb(targetUrl,{migrate:true});
const tables=['teams','designations','members','assignments','priorities','users','sessions','audit','notifications','meta'];
const order={teams:'id',designations:'id',members:'id',users:'id',audit:'id',notifications:'seq'};
try{
 if((await target.prepare('SELECT COUNT(*) AS n FROM members').get()).n||(await target.prepare('SELECT COUNT(*) AS n FROM users').get()).n)
  throw Error('The target database already has data. Copy only runs into an empty database.');
 const data={};
 for(const table of tables)data[table]=await source.prepare(`SELECT * FROM ${table}${order[table]?` ORDER BY ${order[table]}`:''}`).all();
 const insert=async(table,row)=>{const columns=Object.keys(row);await target.prepare(`INSERT INTO ${table}(${columns.join(',')}) VALUES(${columns.map(()=>'?').join(',')})`).run(...columns.map(c=>row[c]));};
 await target.transaction(async()=>{
  // A freshly migrated database holds default categories and posts; replace them with the real ones.
  await target.exec('DELETE FROM teams; DELETE FROM designations;');
  for(const row of data.teams)await insert('teams',row);
  for(const row of data.designations)await insert('designations',row);
  for(const m of data.members)await insert('members',{...m,copyOf:null});
  for(const m of data.members)if(m.copyOf!=null)await target.prepare('UPDATE members SET copyOf=? WHERE id=?').run(m.copyOf,m.id);
  for(const table of ['assignments','priorities','users','sessions','audit'])for(const row of data[table])await insert(table,row);
  for(const {seq,...row} of data.notifications)await insert('notifications',row);
  for(const row of data.meta)await target.prepare('INSERT INTO meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(row.key,row.value);
  for(const table of ['teams','designations','members','users','audit'])
   await target.exec(`SELECT setval(pg_get_serial_sequence('${table}','id'),COALESCE((SELECT MAX(id) FROM ${table}),1),(SELECT MAX(id) FROM ${table}) IS NOT NULL)`);
 });
 for(const table of tables){
  const actual=(await target.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).n;
  if(actual!==data[table].length)throw Error(`Row count mismatch in ${table}: source ${data[table].length}, target ${actual}`);
 }
 console.log('Copied:',tables.map(t=>`${t} ${data[t].length}`).join(', '));
}finally{await source.close();await target.close();}
