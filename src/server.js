import {queueChanges,startSlackWorker} from './slack.js';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { openDb, createUser } from './db.js';
import { canEdit, destination, validDay } from './domain.js';
process.umask(0o077);
const db=await openDb();
if(process.env.ADMIN_PASSWORD && !await db.prepare('SELECT id FROM users LIMIT 1').get()) await createUser(db,{email:process.env.ADMIN_EMAIL || 'admin@localhost',name:'Workspace admin',password:process.env.ADMIN_PASSWORD,role:'admin'});
const fail=(status,message)=>Object.assign(new Error(message),{status});
// Google sign-in, restricted to one Workspace domain. Password login stays off unless PASSWORD_LOGIN=1 (used by tests).
const ALLOWED_DOMAIN=(process.env.ALLOWED_DOMAIN||'scalerailabs.com').toLowerCase();
const REDIRECT_URI=(process.env.PUBLIC_URL||`http://127.0.0.1:${process.env.PORT||3000}`).replace(/\/$/,'')+'/api/auth/google/callback';
const PASSWORD_LOGIN=process.env.PASSWORD_LOGIN==='1';
const secureCookie=process.env.NODE_ENV==='production'?'; Secure':'';
async function googleUser(code){
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({code,client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET,redirect_uri:REDIRECT_URI,grant_type:'authorization_code'})});
 const tok=await r.json().catch(()=>({}));if(!r.ok||!tok.id_token)throw fail(401,'Google sign-in failed. Please try again.');
 // The ID token came straight from Google's token endpoint over TLS, so checking its claims is sufficient (OIDC Core 3.1.3.7).
 const c=JSON.parse(Buffer.from(tok.id_token.split('.')[1],'base64url').toString());
 if(c.aud!==process.env.GOOGLE_CLIENT_ID||!['https://accounts.google.com','accounts.google.com'].includes(c.iss)||c.exp*1000<Date.now())throw fail(401,'Invalid Google sign-in. Please try again.');
 const email=String(c.email||'').toLowerCase();
 if(c.email_verified!==true||String(c.hd||'').toLowerCase()!==ALLOWED_DOMAIN||!email.endsWith('@'+ALLOWED_DOMAIN))throw fail(403,`Only @${ALLOWED_DOMAIN} accounts can sign in.`);
 return {email,name:String(c.name||email.split('@')[0]).slice(0,200)};
}
const members=()=>db.prepare('SELECT m.*,t.section FROM members m JOIN teams t ON t.id=m.teamId ORDER BY m.position,m.id').all();
const assignments=async()=>Object.fromEntries((await db.prepare('SELECT * FROM assignments').all()).map(a=>[`${a.memberId}:${a.day}`,a.value]));
const priorities=async()=>Object.fromEntries((await db.prepare('SELECT * FROM priorities').all()).map(a=>[`${a.memberId}:${a.day}`,Boolean(a.priority)]));
const categories=async()=>(await db.prepare('SELECT section FROM teams GROUP BY section ORDER BY MAX(pinned) DESC,MIN(COALESCE(position,id)),MIN(id)').all()).map(t=>t.section);
const revision=async()=>(await db.prepare("SELECT value FROM meta WHERE key='revision'").get()).value;
const attempts=new Map();
const pinnedSections=async()=>(await db.prepare('SELECT DISTINCT section FROM teams WHERE pinned=1').all()).map(t=>t.section);
const editSectionsFor=async email=>(await db.prepare('SELECT section FROM category_editors WHERE email=lower(?)').all(String(email||''))).map(r=>r.section);
const categoryEditors=async()=>{const out={};for(const r of await db.prepare('SELECT section,email FROM category_editors ORDER BY email').all())(out[r.section]??=[]).push(r.email);return out;};
const designations=()=>db.prepare('SELECT id,name FROM designations ORDER BY position,id').all();
const employmentTypeList=()=>db.prepare('SELECT key,name FROM employment_types ORDER BY position,key').all();
// A person can appear in several sections as copies; profile fields are shared through the root id.
const rootOf=async id=>(await db.prepare('SELECT COALESCE(copyOf,id) AS root FROM members WHERE id=?').get(id))?.root;
function joinedFrom(value){
 if(value===''||value==null)return null;
 if(!validDay(value))throw fail(400,'Enter a valid join date');
 return value;
}
// Deletes one member row; if it is the original of copies elsewhere, the oldest copy becomes the original.
async function removeMemberRow(id){
 const copies=await db.prepare('SELECT id FROM members WHERE copyOf=? ORDER BY id').all(id);
 if(copies.length){const heir=copies[0].id;await db.prepare('UPDATE members SET copyOf=NULL WHERE id=?').run(heir);await db.prepare('UPDATE members SET copyOf=? WHERE copyOf=?').run(heir,id);}
 for(const table of ['assignments','priorities','notifications'])await db.prepare(`DELETE FROM ${table} WHERE memberId=?`).run(id);
 await db.prepare('DELETE FROM members WHERE id=?').run(id);
}
async function profileFrom(body){
 const raw=body.designationId,designationId=raw===''||raw==null?null:Number(raw);
 if(designationId!==null&&!(Number.isInteger(designationId)&&await db.prepare('SELECT id FROM designations WHERE id=?').get(designationId)))throw fail(400,'Choose a valid post');
 const employmentType=body.employmentType||null;
 if(employmentType!==null&&!(typeof employmentType==='string'&&await db.prepare('SELECT key FROM employment_types WHERE key=?').get(employmentType)))throw fail(400,'Choose a valid type');
 return {designationId,employmentType};
}
async function setUserRole(id,role){
 if(!Number.isInteger(id))throw fail(404,'Account not found');
 const target=await db.prepare('SELECT id,role FROM users WHERE id=?').get(id);
 if(!target)throw fail(404,'Account not found');
 if(!['admin','viewer'].includes(role))throw fail(400,'Choose Admin or Non-admin');
 if(target.role==='admin'&&role!=='admin'&&(await db.prepare("SELECT COUNT(*) AS count FROM users WHERE role='admin'").get()).count===1)throw fail(400,'The workspace must retain an administrator');
 await db.prepare('UPDATE users SET role=?,teamId=NULL WHERE id=?').run(role,id);
 await db.prepare('DELETE FROM sessions WHERE userId=?').run(id);
}
// Grants or removes admin access for a person by email, creating a Google-only account when needed.
async function setAccessByEmail(rawEmail,name,role){
 if(!['admin','viewer'].includes(role))throw fail(400,'Choose Admin or Non-admin');
 const email=String(rawEmail||'').trim().toLowerCase();
 const account=email?await db.prepare('SELECT id FROM users WHERE email=?').get(email):null;
 if(account){await setUserRole(account.id,role);return;}
 if(role==='viewer')return; // Non-admin is the default; no account is needed until they sign in.
 if(!email.includes('@'))throw fail(400,'Add an email for this person before granting Admin access');
 if(!PASSWORD_LOGIN&&!email.endsWith('@'+ALLOWED_DOMAIN))throw fail(400,`Only @${ALLOWED_DOMAIN} emails can be admins`);
 await db.prepare('INSERT INTO users(email,name,role,salt,hash) VALUES(?,?,?,?,?)').run(email,String(name).slice(0,200),'admin','google',randomBytes(64).toString('hex'));
}
const sourceInfo=async()=>{const entry=await db.prepare("SELECT details FROM audit WHERE action='local-import' ORDER BY id DESC LIMIT 1").get();return entry?JSON.parse(entry.details):null;};
export const server=http.createServer(async(req,res)=>{
 const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'");
 try {
 const path=new URL(req.url,'http://localhost').pathname;
 if(!path.startsWith('/api/')) {const files={'/':'index.html','/app.js':'app.js','/save-queue.js':'save-queue.js','/grid.js':'grid.js','/resize.js':'resize.js','/dropdown.js':'dropdown.js','/datepicker.js':'datepicker.js','/style.css':'style.css','/assets/favicon.png':'assets/favicon.png','/assets/apple-touch-icon.png':'assets/apple-touch-icon.png','/assets/logo-white.png':'assets/logo-white.png','/assets/logo-black.png':'assets/logo-black.png','/assets/banner.png':'assets/banner.png','/assets/loader-dark.webp':'assets/loader-dark.webp','/assets/loader-light.webp':'assets/loader-light.webp'};if(!files[path])throw fail(404,'Not found');res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.png')?'image/png':path.endsWith('.webp')?'image/webp':'text/html');if(path.startsWith('/assets/'))res.setHeader('Cache-Control','public, max-age=86400');let body=await readFile(new URL('../public/'+files[path],import.meta.url));
  // A hard reload (Cmd/Ctrl+Shift+R) asks to bypass the cache with no-cache; a normal reload sends max-age=0.
  // Mark the page so the client plays the intro, as it does right after sign-in.
  if(path==='/'){res.setHeader('Cache-Control','no-cache');const cc=String(req.headers['cache-control']||'')+' '+String(req.headers.pragma||'');if(/no-cache/i.test(cc))body=Buffer.from(String(body).replace('<html lang="en">','<html lang="en" data-intro="1">'));}
  res.end(body);return;}
 // Load balancer / container health check: confirms the app can reach the database.
 if(path==='/api/health'&&req.method==='GET'){await db.prepare('SELECT 1').get();send(200,{ok:true});return;}
 let body={};
 if(req.method!=='GET') {
  if(req.headers.origin && new URL(req.headers.origin).host!==req.headers.host) throw fail(403,'Origin rejected');
  if(!req.headers['content-type']?.startsWith('application/json')) throw fail(415,'JSON required');
  let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>500000)throw fail(413,'Request too large');}try{body=JSON.parse(raw||'{}');}catch{throw fail(400,'Invalid JSON');}if(!body||typeof body!=='object'||Array.isArray(body))throw fail(400,'A JSON object is required');
 }
 if(path==='/api/auth/google' && req.method==='GET'){
  if(!process.env.GOOGLE_CLIENT_ID||!process.env.GOOGLE_CLIENT_SECRET)throw fail(500,'Google sign-in is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.');
  const state=randomBytes(16).toString('hex'),url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search=new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID,redirect_uri:REDIRECT_URI,response_type:'code',scope:'openid email profile',state,hd:ALLOWED_DOMAIN,prompt:'select_account'});
  res.writeHead(302,{Location:url.href,'Set-Cookie':`oauth_state=${state}; HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=600${secureCookie}`});res.end();return;
 }
 if(path==='/api/auth/google/callback' && req.method==='GET'){
  const q=new URL(req.url,'http://localhost').searchParams,clearState=`oauth_state=; HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=0${secureCookie}`;
  try{
   const expected=(req.headers.cookie||'').split('; ').find(x=>x.startsWith('oauth_state='))?.slice(12);
   if(q.get('error'))throw fail(401,'Google sign-in was cancelled.');
   if(!expected||q.get('state')!==expected||!q.get('code'))throw fail(400,'Sign-in expired. Please try again.');
   const g=await googleUser(q.get('code'));
   // First sign-in creates a Non-admin account with an unusable password.
   const u=await db.prepare('SELECT id FROM users WHERE email=?').get(g.email)
    ||await db.prepare('INSERT INTO users(email,name,role,salt,hash) VALUES(?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET email=excluded.email RETURNING id').get(g.email,g.name,'viewer','google',randomBytes(64).toString('hex'));
   const token=randomBytes(32).toString('hex');
   await db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),u.id,Date.now()+86400000);
   res.writeHead(302,{Location:'/?signed_in=1','Set-Cookie':[`session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400${secureCookie}`,clearState]});res.end();
  }catch(e){
   if(!e.status)console.error(e);
   res.writeHead(302,{Location:'/?auth_error='+encodeURIComponent(e.status?e.message:'Sign-in failed. Please try again.'),'Set-Cookie':clearState});res.end();
  }
  return;
 }
 if(path==='/api/login' && req.method==='POST') {
  if(!PASSWORD_LOGIN)throw fail(404,'Password sign-in is disabled. Use Sign in with Google.');
  const key=req.socket.remoteAddress, now=Date.now();let attempt=attempts.get(key);if(!attempt||attempt.until<now)attempt={count:0,until:now+900000};attempts.set(key,attempt);if(++attempt.count>20)throw fail(429,'Too many attempts. Try again in 15 minutes.');
  const u=await db.prepare('SELECT * FROM users WHERE email=?').get(String(body.email).toLowerCase());const hash=scryptSync(String(body.password),u?.salt||'dummy-salt',64);
  if(!u || !timingSafeEqual(hash,Buffer.from(u.hash,'hex'))) throw fail(401,'Invalid email or password');
  attempts.delete(key);const token=randomBytes(32).toString('hex');await db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),u.id,now+86400000);
  res.setHeader('Set-Cookie',`session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400${process.env.NODE_ENV==='production'?'; Secure':''}`);send(200,{ok:true});return;
 }
 const token=(req.headers.cookie||'').split('; ').find(x=>x.startsWith('session='))?.slice(8)||'';
 const sessionHash=createHash('sha256').update(token).digest('hex');
 const user=await db.prepare('SELECT u.id,u.name,u.email,u.role,u.teamId FROM sessions s JOIN users u ON u.id=s.userId WHERE s.token=? AND s.expires>?').get(sessionHash,Date.now());
 if(user)user.editSections=user.role==='admin'?[]:await editSectionsFor(user.email);
 if(!user)throw fail(401,'Sign in to continue');
 if(path==='/api/state' && req.method==='GET'){const isAdmin=user.role==='admin';
  // Post and employment type are admin-only: strip them before they leave the server for everyone else.
  const all=await members(),visibleMembers=isAdmin?all:all.map(({designationId,employmentType,...m})=>m);
  send(200,{user,passwordLogin:PASSWORD_LOGIN,allowedDomain:ALLOWED_DOMAIN,...(isAdmin?{designations:await designations(),employmentTypes:await employmentTypeList(),categoryEditors:await categoryEditors()}:{}),pinnedSections:await pinnedSections(),editableSections:isAdmin?null:user.editSections,sections:await categories(),source:await sourceInfo(),teams:await db.prepare('SELECT * FROM teams ORDER BY id').all(),members:visibleMembers,assignments:await assignments(),priorities:await priorities(),revision:await revision()});return;}
 if(path==='/api/audit' && req.method==='GET'){if(user.role!=='admin')throw fail(403,'Admin only');send(200,await db.prepare('SELECT a.*,u.name AS actorName FROM audit a LEFT JOIN users u ON u.id=a.actor ORDER BY a.id DESC LIMIT 100').all());return;}
 if(path==='/api/users' && req.method==='GET'){if(user.role!=='admin')throw fail(403,'Admin only');send(200,await db.prepare('SELECT id,name,email,role,teamId FROM users ORDER BY name').all());return;}
 if(path==='/api/admin/people' && req.method==='GET'){
  if(user.role!=='admin')throw fail(403,'Admin only');
  const accounts=new Map((await db.prepare('SELECT id,email,role FROM users').all()).map(u=>[u.email.toLowerCase(),u])),people=new Map();
  for(const m of await members()){
   const root=m.copyOf??m.id;let p=people.get(root);
   if(!p)people.set(root,p={id:root,name:m.name,email:m.email,designationId:m.designationId,employmentType:m.employmentType,sections:[],memberIds:[]});
   if(m.id===root){p.name=m.name;p.email=m.email;}
   p.memberIds.push(m.id);if(!p.sections.includes(m.section))p.sections.push(m.section);
  }
  for(const p of people.values()){const account=accounts.get(String(p.email).trim().toLowerCase());p.access=account?(account.role==='admin'?'admin':'viewer'):null;p.self=account?.id===user.id;}
  send(200,{people:[...people.values()].sort((a,b)=>a.name.localeCompare(b.name)),designations:await designations()});return;
 }
 if(path==='/api/notifications' && req.method==='GET'){
  if(user.role!=='admin')throw fail(403,'Admin only');
  send(200,{configured:Boolean(process.env.SLACK_BOT_TOKEN),counts:await db.prepare('SELECT status,COUNT(*) AS count FROM notifications GROUP BY status ORDER BY status').all(),missingEmails:(await db.prepare("SELECT COUNT(*) AS count FROM members WHERE trim(email)=''").get()).count,items:await db.prepare('SELECT n.id,n.day,n.email,n.status,n.error,n.created,m.name FROM notifications n JOIN members m ON m.id=n.memberId ORDER BY n.seq DESC LIMIT 100').all()});return;
 }
 if(req.method!=='POST')throw fail(404,'Not found');
 if(path==='/api/logout'){await db.prepare('DELETE FROM sessions WHERE token=?').run(sessionHash);res.setHeader('Set-Cookie','session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');send(200,{ok:true});return;}
 const result=await db.transaction(async()=>{
 // Row lock on the revision serialises all writers, like SQLite's BEGIN IMMEDIATE did.
 const locked=(await db.prepare("SELECT value FROM meta WHERE key='revision' FOR UPDATE").get()).value;
 if(body.revision!==locked)throw fail(409,'The workspace changed. Refresh and retry your edit.');
 const admin=()=>{if(user.role!=='admin')throw fail(403,'Only admins can manage teams and people');};
 // Non-admin layout changes stay in their browser; shared workspace writes are admin-only.
 const editorPaths=['/api/cells','/api/member-format'];
 if(user.role!=='admin'&&path!=='/api/password'&&!(user.editSections.length&&editorPaths.includes(path)))throw fail(403,'Only admins can change workspace data. You can rearrange your own table view.');
 if(path==='/api/cells'){
  if(!Array.isArray(body.cells)||!body.cells.length||body.cells.length>1000)throw fail(400,'Provide 1–1000 cells');
  const list=await members(), values=await assignments(),before={...values},beforePriority=await priorities();
  for(const cell of body.cells){const m=list.find(m=>m.id===cell.memberId);if(!m||!canEdit(user,m))throw fail(403,'You can only edit categories you have edit access to');if(cell.priority!==undefined&&typeof cell.priority!=='boolean')throw fail(400,'Priority must be true or false');if(!validDay(cell.day)||typeof cell.value!=='string'||cell.value.length>1000)throw fail(400,'Invalid date or assignment');if(m.joinedOn&&cell.day<m.joinedOn)throw fail(400,`${m.name} joined on ${m.joinedOn}; earlier days can't be edited`);values[`${m.id}:${cell.day}`]=cell.value;}
  for(const cell of body.cells)await db.prepare('INSERT INTO assignments VALUES(?,?,?) ON CONFLICT(memberId,day) DO UPDATE SET value=excluded.value').run(cell.memberId,cell.day,cell.value);
  for(const cell of body.cells)if(cell.priority!==undefined)await db.prepare('INSERT INTO priorities VALUES(?,?,?) ON CONFLICT(memberId,day) DO UPDATE SET priority=excluded.priority').run(cell.memberId,cell.day,Number(cell.priority));
  const moves=[];
  if(body.autoGroup)for(const id of [...new Set(body.cells.map(c=>c.memberId))]){const m=list.find(m=>m.id===id),cell=body.cells.filter(c=>c.memberId===id).at(-1),target=destination(list,values,m,cell.day,cell.value);if(target!==m.teamId){const targetSection=list.find(p=>p.teamId===target)?.section;if(!canEdit(user,{section:targetSection}))throw fail(403,'This assignment would move a person outside your categories. Ask an admin or turn off auto-group.');await db.prepare('UPDATE members SET teamId=?,position=(SELECT COALESCE(MAX(position),0)+1 FROM members) WHERE id=?').run(target,id);moves.push({memberId:id,from:m.teamId,to:target});}}
  await queueChanges(db,list,before,body.cells,user.name,beforePriority);
  body.moves=moves;
 }else if(path==='/api/categories/rename'){
  admin();
  const all=await categories(),from=body.name;
  if(typeof from!=='string'||!all.includes(from))throw fail(404,'Category not found');
  if(typeof body.newName!=='string')throw fail(400,'Enter a category name');
  const name=body.newName.normalize('NFKC').trim().replace(/\s+/g,' ');
  if(!name||name.length>60||/[\x00-\x1f]/.test(name))throw fail(400,'Use a category name of 1–60 characters');
  if(['all','all teams'].includes(name.toLowerCase()))throw fail(400,'This category name is reserved');
  if(all.some(s=>s!==from&&s.normalize('NFKC').toLowerCase()===name.toLowerCase()))throw fail(409,'That category already exists');
  await db.prepare('UPDATE teams SET name=? WHERE section=? AND name=section').run(name,from);
  await db.prepare('UPDATE teams SET section=? WHERE section=?').run(name,from);
  await db.prepare('UPDATE category_editors SET section=? WHERE section=?').run(name,from);
 }else if(path==='/api/categories/pin'){
  admin();
  if(typeof body.name!=='string'||!(await categories()).includes(body.name))throw fail(404,'Category not found');
  if(typeof body.pinned!=='boolean')throw fail(400,'Pinned must be true or false');
  await db.prepare('UPDATE teams SET pinned=? WHERE section=?').run(Number(body.pinned),body.name);
 }else if(path==='/api/categories/editors'){
  admin();
  if(typeof body.name!=='string'||!(await categories()).includes(body.name))throw fail(404,'Category not found');
  if(!Array.isArray(body.emails)||body.emails.length>500)throw fail(400,'Provide a list of emails');
  const emails=[...new Set(body.emails.map(e=>String(e).trim().toLowerCase()))];
  for(const email of emails){
   if(email.length>254||!/^[^\s@]+@[^\s@]+$/.test(email))throw fail(400,`Invalid email: ${email}`);
   if(!PASSWORD_LOGIN&&!email.endsWith('@'+ALLOWED_DOMAIN))throw fail(400,`Only @${ALLOWED_DOMAIN} emails can be given edit access`);
  }
  await db.prepare('DELETE FROM category_editors WHERE section=?').run(body.name);
  for(const email of emails)await db.prepare('INSERT INTO category_editors(section,email) VALUES(?,?)').run(body.name,email);
 }else if(path==='/api/category-order'){
  admin();
  const current=await categories();
  if(!Array.isArray(body.sections)||body.sections.length!==current.length||new Set(body.sections).size!==current.length||body.sections.some(s=>!current.includes(s)))throw fail(400,'Invalid category order');
  for(const [i,section] of body.sections.entries())await db.prepare('UPDATE teams SET position=? WHERE section=?').run(i,section);
 }else if(path==='/api/categories'){
  admin();
  if(typeof body.name!=='string')throw fail(400,'Enter a category name');
  const name=body.name.normalize('NFKC').trim().replace(/\s+/g,' ');
  if(!name||name.length>60||/[\x00-\x1f]/.test(name))throw fail(400,'Use a category name of 1–60 characters');
  if(['all','all teams'].includes(name.toLowerCase()))throw fail(400,'This category name is reserved');
  if((await categories()).some(s=>s.normalize('NFKC').toLowerCase()===name.toLowerCase()))throw fail(409,'That category already exists');
  await db.prepare('INSERT INTO teams(name,section,position) VALUES(?,?,(SELECT COALESCE(MAX(position),0)+1 FROM teams))').run(name,name);
 }else if(path==='/api/categories/delete'){
  admin();
  const all=await categories(),name=body.name;
  if(typeof name!=='string'||!all.includes(name))throw fail(404,'Category not found');
  if(all.length===1)throw fail(400,'Keep at least one category');
  const teamIds=(await db.prepare('SELECT id FROM teams WHERE section=?').all(name)).map(t=>t.id),list=await members(),inside=list.filter(m=>teamIds.includes(m.teamId));
  const target=inside.length&&Number.isInteger(body.moveTo)?await db.prepare('SELECT id,section FROM teams WHERE id=?').get(body.moveTo):null;
  if(inside.length&&(!target||target.section===name))throw fail(400,'Choose a category to move these people to');
  let position=Math.max(-1,...list.map(m=>m.position))+1,moved=0,removed=0;
  for(const m of inside){
   // People who also appear in another category keep that row; this category's copy is removed.
   const elsewhere=await db.prepare('SELECT id FROM members WHERE COALESCE(copyOf,id)=? AND id<>? AND teamId NOT IN (SELECT id FROM teams WHERE section=?)').get(m.copyOf??m.id,m.id,name);
   if(elsewhere){await removeMemberRow(m.id);removed++;}
   else{await db.prepare('UPDATE members SET teamId=?,position=? WHERE id=?').run(target.id,position++,m.id);moved++;}
  }
  await db.prepare('UPDATE users SET teamId=NULL WHERE teamId IN (SELECT id FROM teams WHERE section=?)').run(name);
  await db.prepare('DELETE FROM teams WHERE section=?').run(name);
  await db.prepare('DELETE FROM category_editors WHERE section=?').run(name);
  body.result={moved,removed};
 }else if(path==='/api/members/move'||path==='/api/members/copy'){
  admin();
  if(!Number.isInteger(body.teamId)||!await db.prepare('SELECT id FROM teams WHERE id=?').get(body.teamId))throw fail(400,'Choose a valid category');
  if(!Array.isArray(body.ids)||!body.ids.length||body.ids.length>1000||new Set(body.ids).size!==body.ids.length||body.ids.some(id=>!Number.isInteger(id)))throw fail(400,'Select 1–1000 different people');
  const list=await members();if(body.ids.some(id=>!list.some(m=>m.id===id)))throw fail(404,'A selected person no longer exists');
  let position=Math.max(-1,...list.map(m=>m.position))+1;
  for(const id of body.ids){
   const member=list.find(m=>m.id===id);
   if(member.teamId===body.teamId)continue;
   if(path==='/api/members/copy'){
    const root=member.copyOf??member.id;
    // Repeated copies (including a copy of a copy) never duplicate a destination row.
    if(await db.prepare('SELECT id FROM members WHERE COALESCE(copyOf,id)=? AND teamId=?').get(root,body.teamId))continue;
    const copyId=(await db.prepare('INSERT INTO members(name,email,teamId,position,nameBold,copyOf,designationId,employmentType,joinedOn) VALUES(?,?,?,?,?,?,?,?,?) RETURNING id').get(member.name,member.email,body.teamId,position++,member.nameBold,root,member.designationId,member.employmentType,member.joinedOn)).id;
    await db.prepare('INSERT INTO assignments(memberId,day,value) SELECT ?::int,day,value FROM assignments WHERE memberId=?').run(copyId,id);
    await db.prepare('INSERT INTO priorities(memberId,day,priority) SELECT ?::int,day,priority FROM priorities WHERE memberId=?').run(copyId,id);
   }else await db.prepare('UPDATE members SET teamId=?,position=? WHERE id=?').run(body.teamId,position++,id);
  }
 }else if(path==='/api/member-format'){
  const member=(await members()).find(m=>m.id===body.id);
  if(!member)throw fail(404,'Member not found');
  if(!canEdit(user,member))throw fail(403,'You can only format names in categories you have edit access to');
  if(typeof body.bold!=='boolean')throw fail(400,'Bold must be true or false');
  await db.prepare('UPDATE members SET nameBold=? WHERE id=?').run(Number(body.bold),member.id);
 }else if(path==='/api/member'){
  if(body.id!==undefined&&body.id!==null&&!Number.isInteger(body.id))throw fail(404,'Member not found');
  const existing=body.id?(await members()).find(m=>m.id===body.id):null;
  if(body.id&&!existing)throw fail(404,'Member not found');
  if(user.role!=='admin'&&(!existing||!canEdit(user,existing)||body.teamId!==existing.teamId))throw fail(403,'Leads may edit details only within their own team');
  if(typeof body.name!=='string'||!body.name.trim()||body.name.length>200)throw fail(400,'A name is required');if(!Number.isInteger(body.teamId)||!await db.prepare('SELECT id FROM teams WHERE id=?').get(body.teamId))throw fail(400,'Choose a valid team');
  const email=String(body.email||'').trim();if(email.length>254||(email&&!/^[^\s@]+@[^\s@]+$/.test(email)))throw fail(400,'Enter a valid email');
  const hasProfile='designationId' in body||'employmentType' in body,profile=hasProfile?await profileFrom(body):{designationId:null,employmentType:null};
  if(body.access!==undefined&&!['admin','viewer'].includes(body.access))throw fail(400,'Choose Admin or Non-admin');
  const joinedOn='joinedOn' in body?joinedFrom(body.joinedOn):undefined;
  let id=body.id;
  if(body.id)await db.prepare('UPDATE members SET name=?,email=?,teamId=? WHERE id=?').run(body.name.trim(),email,body.teamId,body.id);
  else id=(await db.prepare('INSERT INTO members(name,email,teamId,position,designationId,employmentType,joinedOn) VALUES(?,?,?,(SELECT COALESCE(MAX(position),0)+1 FROM members),?,?,?) RETURNING id').get(body.name.trim(),email,body.teamId,profile.designationId,profile.employmentType,joinedOn??null)).id;
  if(hasProfile)await db.prepare('UPDATE members SET designationId=?,employmentType=? WHERE COALESCE(copyOf,id)=?').run(profile.designationId,profile.employmentType,await rootOf(id));
  if(body.id&&joinedOn!==undefined)await db.prepare('UPDATE members SET joinedOn=? WHERE COALESCE(copyOf,id)=?').run(joinedOn,await rootOf(id));
  if(body.access)await setAccessByEmail(email,body.name.trim(),body.access);
 }else if(path==='/api/member-profile'){
  admin();const root=Number.isInteger(body.id)?await rootOf(body.id):undefined;if(!root)throw fail(404,'Person not found');
  const profile=await profileFrom(body);
  await db.prepare('UPDATE members SET designationId=?,employmentType=? WHERE COALESCE(copyOf,id)=?').run(profile.designationId,profile.employmentType,root);
 }else if(path==='/api/member-access'){
  admin();const root=Number.isInteger(body.id)?await rootOf(body.id):undefined;if(!root)throw fail(404,'Person not found');
  const person=await db.prepare('SELECT name,email FROM members WHERE id=?').get(root);
  await setAccessByEmail(person.email,person.name,body.role);
 }else if(path==='/api/designations'){
  admin();
  const clean=v=>{if(typeof v!=='string')throw fail(400,'Enter a post name');const name=v.normalize('NFKC').trim().replace(/\s+/g,' ');if(!name||name.length>60||/[\x00-\x1f]/.test(name))throw fail(400,'Use a post name of 1–60 characters');return name;};
  const taken=(name,except=null)=>db.prepare('SELECT id FROM designations WHERE lower(name)=lower(?) AND id IS DISTINCT FROM CAST(? AS INTEGER)').get(name,except);
  const existing=Number.isInteger(body.id)?await db.prepare('SELECT id FROM designations WHERE id=?').get(body.id):null;
  if(body.op==='add'){const name=clean(body.name);if(await taken(name))throw fail(409,'That post already exists');await db.prepare('INSERT INTO designations(name,position) VALUES(?,(SELECT COALESCE(MAX(position),-1)+1 FROM designations))').run(name);}
  else if(body.op==='rename'){if(!existing)throw fail(404,'Post not found');const name=clean(body.name);if(await taken(name,existing.id))throw fail(409,'That post already exists');await db.prepare('UPDATE designations SET name=? WHERE id=?').run(name,existing.id);}
  else if(body.op==='remove'){if(!existing)throw fail(404,'Post not found');await db.prepare('UPDATE members SET designationId=NULL WHERE designationId=?').run(existing.id);await db.prepare('DELETE FROM designations WHERE id=?').run(existing.id);}
  else throw fail(400,'Unknown post action');
 }else if(path==='/api/employment-types'){
  admin();
  const clean=v=>{if(typeof v!=='string')throw fail(400,'Enter a type name');const name=v.normalize('NFKC').trim().replace(/\s+/g,' ');if(!name||name.length>60||/[\x00-\x1f]/.test(name))throw fail(400,'Use a type name of 1–60 characters');return name;};
  const taken=(name,except=null)=>db.prepare('SELECT key FROM employment_types WHERE lower(name)=lower(?) AND key IS DISTINCT FROM CAST(? AS TEXT)').get(name,except);
  const existing=typeof body.key==='string'?await db.prepare('SELECT key FROM employment_types WHERE key=?').get(body.key):null;
  if(body.op==='add'){
   const name=clean(body.name);if(await taken(name))throw fail(409,'That type already exists');
   // The key is a stable slug of the first name; renaming later keeps it.
   const base=name.toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,40)||'type';let key=base;
   for(let n=2;await db.prepare('SELECT key FROM employment_types WHERE key=?').get(key);n++)key=`${base}_${n}`;
   await db.prepare('INSERT INTO employment_types(key,name,position) VALUES(?,?,(SELECT COALESCE(MAX(position),-1)+1 FROM employment_types))').run(key,name);
  }
  else if(body.op==='rename'){if(!existing)throw fail(404,'Type not found');const name=clean(body.name);if(await taken(name,existing.key))throw fail(409,'That type already exists');await db.prepare('UPDATE employment_types SET name=? WHERE key=?').run(name,existing.key);}
  else if(body.op==='remove'){if(!existing)throw fail(404,'Type not found');await db.prepare('UPDATE members SET employmentType=NULL WHERE employmentType=?').run(existing.key);await db.prepare('DELETE FROM employment_types WHERE key=?').run(existing.key);}
  else throw fail(400,'Unknown type action');
 }else if(path==='/api/reorder'){
  admin();const list=await members();
  if(!Array.isArray(body.ids)||!body.ids.length||new Set(body.ids).size!==body.ids.length||body.ids.some(id=>!list.some(m=>m.id===id)))throw fail(400,'Invalid order');
  if(body.teamId){
   if(!Number.isInteger(body.teamId)||!await db.prepare('SELECT id FROM teams WHERE id=?').get(body.teamId))throw fail(400,'Invalid team');
   const end=Math.max(-1,...list.map(m=>m.position))+1;
   for(const [i,id] of body.ids.entries())await db.prepare('UPDATE members SET position=?,teamId=? WHERE id=?').run(end+i,body.teamId,id);
  }else{
   if(body.ids.length!==list.length)throw fail(400,'Reordering requires the complete member order');
   for(const [i,id] of body.ids.entries())await db.prepare('UPDATE members SET position=? WHERE id=?').run(i,id);
  }
 }else if(path==='/api/notifications/retry'){
  admin();const item=typeof body.id==='string'?await db.prepare("SELECT * FROM notifications WHERE id=? AND status IN ('blocked','failed')").get(body.id):null;
  if(!item)throw fail(400,'Only blocked or failed messages can be retried');
  const member=await db.prepare('SELECT email FROM members WHERE id=?').get(item.memberId);
  await db.prepare("UPDATE notifications SET status='pending',attempts=0,nextAttempt=0,error=NULL,email=? WHERE id=?").run(member.email.trim().toLowerCase(),item.id);
 }else if(path==='/api/password'){
  if(!PASSWORD_LOGIN)throw fail(404,'Passwords are managed by Google sign-in.');
  const account=await db.prepare('SELECT salt,hash FROM users WHERE id=?').get(user.id);
  if(typeof body.currentPassword!=='string'||typeof body.password!=='string'||body.password.length<12||body.password.length>1024)throw fail(400,'Current password and a new password of 12–1024 characters are required');
  if(!timingSafeEqual(scryptSync(body.currentPassword,account.salt,64),Buffer.from(account.hash,'hex')))throw fail(403,'Current password is incorrect');
  const salt=randomBytes(16).toString('hex'),hash=scryptSync(body.password,salt,64).toString('hex');
  await db.prepare('UPDATE users SET salt=?,hash=? WHERE id=?').run(salt,hash,user.id);
  await db.prepare('DELETE FROM sessions WHERE userId=? AND token<>?').run(user.id,sessionHash);
 }else if(path==='/api/user-access'){
  admin();await setUserRole(body.id,body.role);
 }else if(path==='/api/users'){admin();const role=body.role??'viewer';if(!['admin','viewer'].includes(role))throw fail(400,'Choose Admin or Non-admin');
  // With Google sign-in, new accounts are pre-provisioned for a company email and get an unusable random password.
  if(!PASSWORD_LOGIN){if(!String(body.email||'').trim().toLowerCase().endsWith('@'+ALLOWED_DOMAIN))throw fail(400,`Use an @${ALLOWED_DOMAIN} email address.`);body.password=randomBytes(32).toString('hex');}
  await createUser(db,{...body,role,teamId:null});
 }else throw fail(404,'Not found');
 const details={...body};delete details.password;delete details.currentPassword;await db.prepare('INSERT INTO audit(actor,action,details) VALUES(?,?,?)').run(user.id,path,JSON.stringify(details));
 return (await db.prepare("UPDATE meta SET value=value+1 WHERE key='revision' RETURNING value").get()).value;
 });
 send(200,{ok:true,revision:result,moves:body.moves||[],slackConfigured:Boolean(process.env.SLACK_BOT_TOKEN)});
 }catch(e){const status=e.status||500;if(status===500)console.error(e);send(status,{error:status===500?'Internal server error':e.message});}
});
const stopNotifications=process.env.TRACKER_NO_LISTEN==='1'?()=>{}:startSlackWorker(db,process.env.SLACK_BOT_TOKEN);
server.on('close',stopNotifications);
export const closeDatabase=()=>db.close();
server.on('error',error=>{console.error(error.code==='EADDRINUSE'?'The selected port is already in use. Set PORT to an available port.':error.code==='EPERM'?'This environment does not permit opening a server port. Run npm start from a terminal with local network permissions.':'Server startup failed.');process.exitCode=1;});
if(process.env.TRACKER_NO_LISTEN!=='1') server.listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>console.log('TaskBoard listening on http://'+(process.env.HOST||'127.0.0.1')+':'+(process.env.PORT||3000)));
