// Local-only import. This script never connects to or writes to Google Sheets.
import {readFileSync} from 'node:fs';
import {openDb} from '../src/db.js';
import {sections,validDay} from '../src/domain.js';
const file=process.argv[2];
if(!file)throw Error('Usage: node scripts/import-snapshot.js /path/to/snapshot.json');
const snapshot=JSON.parse(readFileSync(file,'utf8'));
if(!Array.isArray(snapshot.members))throw Error('Expected { members: [{ name, email, section, team, assignments: { YYYY-MM-DD: task } }] }');
const db=await openDb();
if(await db.prepare('SELECT id FROM members LIMIT 1').get())throw Error('Import requires an empty workspace to prevent accidental duplicates or overwrites.');
try{await db.transaction(async()=>{
 for(const [index,member] of snapshot.members.entries()){
  if(!member.name || !sections.includes(member.section))throw Error(`Invalid name or section at member ${index+1}`);
  const name=member.section;
  if(member.team&&member.team!==member.section)throw Error('Custom team creation is no longer supported; use a fixed section.');
  let team=await db.prepare('SELECT id FROM teams WHERE name=? AND section=?').get(name,member.section);
  if(!team)throw Error(`Missing fixed section: ${member.section}`);
  const id=(await db.prepare('INSERT INTO members(name,email,teamId,position) VALUES(?,?,?,?) RETURNING id').get(member.name,member.email||'',team.id,index)).id;
  for(const [day,value] of Object.entries(member.assignments||{})){
   if(!validDay(day)||typeof value!=='string')throw Error(`Invalid assignment for ${member.name}`);
   await db.prepare('INSERT INTO assignments VALUES(?,?,?)').run(id,day,value);
  }
 }
 await db.prepare('INSERT INTO audit(action,details) VALUES(?,?)').run('local-import',JSON.stringify({source:snapshot.source||file,count:snapshot.members.length,complete:snapshot.complete===true,coverage:snapshot.coverage||'Coverage not specified'}));
 await db.exec("UPDATE meta SET value=value+1 WHERE key='revision'");
 });
 console.log(`Imported ${snapshot.members.length} members into the local database. The source sheet was not modified.`);
}finally{await db.close();}
