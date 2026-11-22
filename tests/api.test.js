import test from 'node:test';
import assert from 'node:assert/strict';
import {freshDatabase,sql} from './pg.js';
import {Readable} from 'node:stream';
test('authentication, role boundaries, atomic edits, conflict detection and audit',async()=>{
 const database=await freshDatabase();
 process.env.DATABASE_URL=database.url;process.env.ADMIN_EMAIL='admin@example.test';process.env.ADMIN_PASSWORD='test-password-long';process.env.TRACKER_NO_LISTEN='1';process.env.PASSWORD_LOGIN='1';process.env.GOOGLE_CLIENT_ID='client-test';process.env.GOOGLE_CLIENT_SECRET='secret-test';process.env.ALLOWED_DOMAIN='scalerailabs.com';process.env.PUBLIC_URL='http://127.0.0.1:3002';
 const {server,closeDatabase}=await import('../src/server.js');
 try {
 const request=(path,body,cookie='')=>new Promise(resolve=>{
  const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);req.url='/api/'+path;req.method=body?'POST':'GET';req.headers={'content-type':'application/json',cookie,host:'localhost'};req.socket={remoteAddress:'test'};
  const headers={};let status=200;const res={setHeader:(key,value)=>headers[key.toLowerCase()]=value,writeHead:(code,h)=>{status=code;Object.assign(headers,h);},end:raw=>resolve({status,data:JSON.parse(raw),cookie:headers['set-cookie']?.split(';')[0]})};
  server.emit('request',req,res);
 });
 assert.equal((await request('state')).status,401);
 const admin=(await request('login',{email:'admin@example.test',password:'test-password-long'})).cookie;
 let s=(await request('state',null,admin)).data;
 const write=async(path,body,cookie=admin)=>{const current=(await request('state',null,cookie)).data;return request(path,{...body,revision:current.revision},cookie);};
 assert.equal((await write('member',{name:'Alice',teamId:1})).status,200);
 assert.equal((await write('member',{name:'Bob',teamId:2})).status,200);
 assert.equal((await write('users',{name:'Lead',email:'lead@example.test',password:'lead-password-long',role:'viewer',teamId:1})).status,200);
 assert.equal((await write('users',{name:'Viewer',email:'viewer@example.test',password:'viewer-password-long',role:'viewer'})).status,200);
 await sql(database.url,"UPDATE users SET role='lead',teamId=1 WHERE email=$1",['lead@example.test']);
 const lead=(await request('login',{email:'lead@example.test',password:'lead-password-long'})).cookie;
 const viewer=(await request('login',{email:'viewer@example.test',password:'viewer-password-long'})).cookie;
 const cell={memberId:1,day:'2026-11-05',value:'Z'};
 assert.equal((await write('cells',{cells:[cell]},viewer)).status,403);
 assert.equal((await write('cells',{cells:[cell]},lead)).status,403);
 assert.equal((await write('cells',{cells:[cell]},admin)).status,200);
 const initialNotifications=(await request('notifications',null,admin)).data.items.length;
 assert.equal(initialNotifications,1);
 assert.equal((await request('notifications',null,lead)).status,403);
 assert.equal((await write('cells',{cells:[cell]},lead)).status,403);
 assert.equal((await write('cells',{cells:[cell]},admin)).status,200);
 assert.equal((await request('notifications',null,admin)).data.items.length,initialNotifications);
 assert.equal((await write('cells',{cells:[{...cell,value:'CHANGED'},{...cell,memberId:2}]},lead)).status,403);
 assert.equal((await request('state',null,lead)).data.assignments['1:2026-11-05'],'Z');
 assert.equal((await request('notifications',null,admin)).data.items.length,initialNotifications);
 assert.equal((await write('member',{name:'Eve',teamId:1},lead)).status,403);
 assert.equal((await write('member',{id:1,name:'Alice Updated',email:'alice@example.test',teamId:1},lead)).status,403);
 assert.equal((await write('member',{id:1,name:'Alice Updated',email:'alice@example.test',teamId:1},admin)).status,200);
 assert.equal((await write('member',{id:1,name:'Alice Updated',teamId:2},lead)).status,403);
 assert.equal((await write('member',{id:2,name:'Unauthorized change',teamId:2},lead)).status,403);
 assert.equal((await write('member',{id:1,name:'Viewer change',teamId:1},viewer)).status,403);
 assert.equal((await request('state',null,lead)).data.members.find(m=>m.id===1).name,'Alice Updated');
 assert.equal((await request('cells',{cells:[cell],revision:0},admin)).status,409);
 assert.equal((await request('audit',null,lead)).status,403);
 const audit=(await request('audit',null,admin)).data;
 assert.ok(audit.length>=5);assert.ok(!JSON.stringify(audit).includes('password-long'));

 // Team creation/editing has been removed, including direct API access.
 assert.equal((await write('team',{name:'New team',section:'Devs'})).status,404);
 assert.equal((await write('team',{id:1,name:'Renamed',section:'Devs'})).status,404);
 const second=(await sql(database.url,'INSERT INTO teams(name,section) VALUES($1,$2) RETURNING id',['Legacy group','Devs']))[0].id;
 let current=(await request('state',null,admin)).data;
 for(const name of ['Cora','Dan','Emi'])assert.equal((await write('member',{name,teamId:1})).status,200);
 assert.equal((await write('reorder',{ids:[2],teamId:second})).status,200);
 current=(await request('state',null,admin)).data;
 const bob=current.members.find(m=>m.id===2);
 assert.equal(bob.teamId,second);
 assert.equal(bob.position,Math.max(...current.members.map(m=>m.position)));
 assert.equal((await write('reorder',{ids:[1]})).status,400);
 assert.equal((await write('cells',{cells:[{...cell,day:'2026-02-30'}]})).status,400);
 const peers=current.members.filter(m=>m.teamId===1);
 assert.equal((await write('cells',{cells:peers.map(m=>({...cell,memberId:m.id}))})).status,200);
 // Lead cannot cause an automatic move beyond their own scope; the write rolls back.
 assert.equal((await write('users',{name:'Second lead',email:'second@example.test',password:'second-password-long',role:'viewer',teamId:second})).status,200);
 const secondLead=(await request('login',{email:'second@example.test',password:'second-password-long'})).cookie;
 assert.equal((await write('cells',{cells:[{...cell,memberId:2}],autoGroup:true},secondLead)).status,403);
 assert.equal((await request('state',null,admin)).data.assignments['2:2026-11-05'],undefined);
 const grouped=await write('cells',{cells:[{...cell,memberId:2}],autoGroup:true});
 assert.equal(grouped.status,200);assert.deepEqual(grouped.data.moves,[{memberId:2,from:second,to:1}]);
 current=(await request('state',null,admin)).data;
 assert.equal(current.members.find(m=>m.id===2).teamId,1);
 assert.equal(current.assignments['2:2026-11-05'],'Z');
 // Scope follows current membership, rather than being cached in the lead's session.
 assert.equal((await write('cells',{cells:[{...cell,memberId:2,value:'changed'}]},secondLead)).status,403);

 assert.equal((await write('member',{id:999,name:'Missing',teamId:1})).status,404);

 assert.equal((await request('users',null,lead)).status,403);
 const accounts=(await request('users',null,admin)).data;
 assert.ok(accounts.every(u=>!('hash' in u)&&!('salt' in u)));
 const adminId=accounts.find(u=>u.role==='admin').id;
 assert.equal((await write('user-access',{id:adminId,role:'viewer'})).status,400);
 const extraSession=(await request('login',{email:'lead@example.test',password:'lead-password-long'})).cookie;
 assert.equal((await write('password',{currentPassword:'wrong',password:'replacement-password'},lead)).status,403);
 assert.equal((await write('password',{currentPassword:'lead-password-long',password:'replacement-password'},lead)).status,200);
 assert.equal((await request('state',null,extraSession)).status,401);
 assert.equal((await request('login',{email:'lead@example.test',password:'lead-password-long'})).status,401);
 assert.equal((await request('login',{email:'lead@example.test',password:'replacement-password'})).status,200);
 assert.ok(!JSON.stringify((await request('audit',null,admin)).data).includes('replacement-password'));
 const secondId=accounts.find(u=>u.email==='second@example.test').id;
 assert.equal((await write('user-access',{id:secondId,role:'viewer'})).status,200);
 assert.equal((await request('state',null,secondLead)).status,401);
 const demoted=(await request('login',{email:'second@example.test',password:'second-password-long'})).cookie;
 assert.equal((await write('cells',{cells:[cell]},demoted)).status,403);

 assert.equal((await write('cells',{cells:[{...cell,priority:true}]},admin)).status,200);
 assert.equal((await request('state',null,lead)).data.priorities['1:2026-11-05'],true);
 assert.equal((await write('cells',{cells:[{...cell,value:'Changed text'}]},admin)).status,200);
 assert.equal((await request('state',null,lead)).data.priorities['1:2026-11-05'],true);
 assert.equal((await write('cells',{cells:[{...cell,priority:false}]},viewer)).status,403);
 assert.equal((await write('cells',{cells:[{...cell,priority:'yes'}]},admin)).status,400);
 assert.equal((await request('state',null,lead)).data.priorities['1:2026-11-05'],true);
 assert.equal((await write('cells',{cells:[{...cell,priority:false}]},admin)).status,200);
 assert.equal((await request('state',null,lead)).data.priorities['1:2026-11-05'],false);

 const beforeFormatting=(await request('notifications',null,admin)).data.items.length;
 assert.equal((await write('member-format',{id:1,bold:true},lead)).status,403);
 assert.equal((await write('member-format',{id:1,bold:true},admin)).status,200);
 assert.equal((await request('state',null,admin)).data.members.find(m=>m.id===1).nameBold,1);
 assert.equal((await write('member-format',{id:1,bold:false},viewer)).status,403);
 assert.equal((await write('member-format',{id:1,bold:'yes'},admin)).status,400);
 assert.equal((await write('member-format',{id:9999,bold:true},admin)).status,404);
 assert.equal((await request('notifications',null,admin)).data.items.length,beforeFormatting);
 assert.equal((await write('member-format',{id:1,bold:false},admin)).status,200);
 assert.equal((await request('state',null,admin)).data.members.find(m=>m.id===1).nameBold,0);

 // Categories are admin-managed and are returned from durable storage.
 assert.equal((await write('categories',{name:'Research'},lead)).status,403);
 assert.equal((await write('categories',{name:'Research'},viewer)).status,403);
 assert.equal((await write('categories',{name:'  Research  '})).status,200);
 let withCategory=(await request('state',null,admin)).data;
 assert.ok(withCategory.sections.includes('Research'));
 const research=withCategory.teams.find(t=>t.section==='Research').id;
 assert.equal((await write('categories',{name:'research'})).status,409);
 assert.equal((await write('categories',{name:'  '})).status,400);
 assert.equal((await write('categories',{name:'All'})).status,400);
 assert.equal((await write('members/move',{ids:[1,2],teamId:research},lead)).status,403);
 assert.equal((await write('members/move',{ids:[1,999999],teamId:research})).status,404);
 assert.equal((await request('state',null,admin)).data.members.find(m=>m.id===1).teamId,1);
 assert.equal((await write('members/move',{ids:[1,1],teamId:research})).status,400);
 assert.equal((await write('members/move',{ids:[],teamId:research})).status,400);
 assert.equal((await write('members/move',{ids:[1,2],teamId:999999})).status,400);
 const tasksBeforeMove=(await request('state',null,admin)).data.assignments;
 assert.equal((await write('members/move',{ids:[1,2],teamId:research})).status,200);
 withCategory=(await request('state',null,admin)).data;
 assert.equal(withCategory.members.find(m=>m.id===1).section,'Research');
 assert.equal(withCategory.members.find(m=>m.id===2).teamId,research);
 assert.deepEqual(withCategory.assignments,tasksBeforeMove);
 assert.equal((await write('member',{name:'New research member',email:'research@example.test',teamId:research})).status,200);
 assert.equal((await request('state',null,admin)).data.members.find(m=>m.name==='New research member').section,'Research');
 // Copy preserves the source, snapshots tasks/priorities, and is safe to repeat.
 assert.equal((await write('cells',{cells:[{...cell,priority:true}]})).status,200);
 assert.equal((await write('members/copy',{ids:[1],teamId:2},lead)).status,403);
 assert.equal((await write('members/copy',{ids:[1],teamId:2},viewer)).status,403);
 assert.equal((await write('members/copy',{ids:[1,999999],teamId:2})).status,404);
 assert.equal((await write('members/copy',{ids:[1],teamId:999999})).status,400);
 const beforeCopy=(await request('state',null,admin)).data;
 assert.equal((await write('members/copy',{ids:[1],teamId:2})).status,200);
 let copied=(await request('state',null,admin)).data;
 const copy=copied.members.find(m=>m.copyOf===1&&m.teamId===2);
 assert.ok(copy);assert.equal(copy.name,beforeCopy.members.find(m=>m.id===1).name);
 assert.equal(copied.members.find(m=>m.id===1).teamId,research);
 assert.equal(copied.assignments[`${copy.id}:${cell.day}`],beforeCopy.assignments[`1:${cell.day}`]);
 assert.equal(copied.priorities[`${copy.id}:${cell.day}`],true);
 assert.equal((await write('members/copy',{ids:[1,copy.id],teamId:2})).status,200);
 assert.equal((await request('state',null,admin)).data.members.length,copied.members.length);
 assert.equal((await write('cells',{cells:[{...cell,memberId:copy.id,value:'Independent copy'}]})).status,200);
 assert.equal((await request('state',null,admin)).data.assignments[`1:${cell.day}`],beforeCopy.assignments[`1:${cell.day}`]);
 assert.equal((await write('members/move',{ids:[copy.id],teamId:3})).status,200);
 copied=(await request('state',null,admin)).data;
 assert.equal(copied.members.find(m=>m.id===copy.id).teamId,3);
 assert.equal(copied.members.find(m=>m.id===1).teamId,research);
 assert.equal(copied.assignments[`${copy.id}:${cell.day}`],'Independent copy');

 // Non-admins cannot bypass the personal-layout UI to mutate shared data.
 for(const cookie of [lead,viewer]){
  const snapshot=(await request('state',null,cookie)).data;
  assert.equal((await write('reorder',{ids:snapshot.members.map(m=>m.id)},cookie)).status,403);
  assert.equal((await write('reorder',{ids:[1],teamId:2},cookie)).status,403);
  assert.equal((await write('cells',{cells:[{...cell,value:'forbidden',priority:true}]},cookie)).status,403);
  assert.equal((await write('user-access',{id:adminId,role:'viewer'},cookie)).status,403);
  assert.equal((await request('state',null,cookie)).data.revision,snapshot.revision);
 }
 assert.equal((await write('users',{name:'No new leads',email:'newlead@example.test',password:'long-password-test',role:'lead',teamId:1})).status,400);
 // Omitted access defaults to non-admin; only explicit admin grants elevate it.
 assert.equal((await write('users',{name:'Default access',email:'default@example.test',password:'default-password-long'})).status,200);
 const defaultAccount=(await request('users',null,admin)).data.find(u=>u.email==='default@example.test');
 assert.equal(defaultAccount.role,'viewer');
 const defaultSession=(await request('login',{email:'default@example.test',password:'default-password-long'})).cookie;
 assert.equal((await write('cells',{cells:[cell]},defaultSession)).status,403);
 assert.equal((await write('user-access',{id:defaultAccount.id,role:'admin'})).status,200);
 assert.equal((await request('state',null,defaultSession)).status,401);
 assert.equal((await request('users',null,admin)).data.find(u=>u.id===defaultAccount.id).role,'admin');
 assert.equal((await write('user-access',{id:defaultAccount.id,role:'viewer'})).status,200);
 assert.equal((await request('users',null,admin)).data.find(u=>u.id===defaultAccount.id).role,'viewer');
 assert.equal((await sql(database.url,'SELECT section FROM teams WHERE id=$1',[research]))[0].section,'Research');
 assert.equal((await request('logout',{},lead)).status,200);assert.equal((await request('state',null,lead)).status,401);

 // Google sign-in: only verified accounts from the allowed Workspace domain get in.
 const raw=(url,cookie='')=>new Promise(resolve=>{
  const req=Readable.from([]);req.url=url;req.method='GET';req.headers={cookie,host:'localhost'};req.socket={remoteAddress:'test'};
  const headers={};let status=200;const res={setHeader:(k,v)=>headers[k.toLowerCase()]=v,writeHead:(code,h)=>{status=code;for(const [k,v] of Object.entries(h||{}))headers[k.toLowerCase()]=v;},end:()=>resolve({status,headers})};
  server.emit('request',req,res);
 });
 const start=await raw('/api/auth/google');
 assert.equal(start.status,302);
 const authUrl=new URL(start.headers.location);
 assert.equal(authUrl.origin,'https://accounts.google.com');
 assert.equal(authUrl.searchParams.get('hd'),'scalerailabs.com');
 assert.equal(authUrl.searchParams.get('redirect_uri'),'http://127.0.0.1:3002/api/auth/google/callback');
 const state=authUrl.searchParams.get('state'),stateCookie=start.headers['set-cookie'].split(';')[0];
 assert.match(start.headers['set-cookie'],/SameSite=Lax/);
 const realFetch=globalThis.fetch;
 const signInAs=async claims=>{
  const enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  globalThis.fetch=async()=>({ok:true,json:async()=>({id_token:`${enc({alg:'RS256'})}.${enc({iss:'https://accounts.google.com',aud:'client-test',exp:Math.floor(Date.now()/1000)+300,email_verified:true,...claims})}.sig`})});
  try{return await raw(`/api/auth/google/callback?state=${state}&code=abc`,stateCookie);}finally{globalThis.fetch=realFetch;}
 };
 const errorOf=r=>new URL(r.headers.location,'http://x').searchParams.get('auth_error');
 assert.equal(errorOf(await raw(`/api/auth/google/callback?state=wrong&code=abc`,stateCookie)),'Sign-in expired. Please try again.');
 assert.match(errorOf(await signInAs({email:'someone@gmail.com'})),/Only @scalerailabs\.com/);
 assert.match(errorOf(await signInAs({email:'x@scalerailabs.com'})),/Only @scalerailabs\.com/); // no hd claim: not a Workspace account
 assert.match(errorOf(await signInAs({email:'x@scalerailabs.com',hd:'scalerailabs.com',email_verified:false})),/Only @scalerailabs\.com/);
 assert.match(errorOf(await signInAs({email:'x@evil.com',hd:'scalerailabs.com'})),/Only @scalerailabs\.com/);
 assert.match(errorOf(await signInAs({email:'x@scalerailabs.com',hd:'scalerailabs.com',aud:'someone-else'})),/Invalid Google sign-in/);
 const ok=await signInAs({email:'New.Person@scalerailabs.com',hd:'scalerailabs.com',name:'New Person'});
 assert.equal(ok.status,302);assert.equal(ok.headers.location,'/?signed_in=1');
 const googleSession=[].concat(ok.headers['set-cookie']).find(c=>c.startsWith('session=')).split(';')[0];
 const me=(await request('state',null,googleSession)).data.user;
 assert.equal(me.email,'new.person@scalerailabs.com');assert.equal(me.role,'viewer');
 const again=await signInAs({email:'new.person@scalerailabs.com',hd:'scalerailabs.com'});
 assert.equal((await request('state',null,[].concat(again.headers['set-cookie']).find(c=>c.startsWith('session=')).split(';')[0])).data.user.id,me.id);

 // Admin-only profile (post, type), join dates, posts, access and category deletion.
 let st=(await request('state',null,admin)).data;
 const mts1=st.designations.find(d=>d.name==='MTS 1').id;
 assert.equal((await write('member',{name:'Late Joiner',email:'late@scalerailabs.com',teamId:1,designationId:mts1,employmentType:'intern',joinedOn:'2026-11-20'})).status,200);
 st=(await request('state',null,admin)).data;const late=st.members.find(m=>m.name==='Late Joiner');
 assert.equal(late.employmentType,'intern');assert.equal(late.designationId,mts1);
 const nonAdmin=(await request('state',null,googleSession)).data,seen=nonAdmin.members.find(m=>m.id===late.id);
 assert.equal(nonAdmin.designations,undefined);assert.equal(seen.employmentType,undefined);assert.equal(seen.designationId,undefined);assert.equal(seen.joinedOn,'2026-11-20');
 assert.equal((await request('admin/people',null,googleSession)).status,403);
 assert.equal((await write('member-profile',{id:late.id,employmentType:'contract'},googleSession)).status,403);
 assert.equal((await write('cells',{cells:[{memberId:late.id,day:'2026-11-19',value:'X'}]})).status,400);
 assert.equal((await write('cells',{cells:[{memberId:late.id,day:'2026-11-20',value:'X'}]})).status,200);
 assert.equal((await write('member-profile',{id:late.id,designationId:null,employmentType:'freelance'})).status,400);
 assert.equal((await write('member-profile',{id:late.id,designationId:mts1,employmentType:'contract'})).status,200);
 assert.equal((await write('designations',{op:'add',name:'mts 1'})).status,409);
 assert.equal((await write('designations',{op:'add',name:'MTS 3'})).status,200);
 assert.equal((await write('designations',{op:'remove',id:mts1})).status,200);
 st=(await request('state',null,admin)).data;
 assert.equal(st.members.find(m=>m.id===late.id).designationId,null);assert.ok(st.designations.some(d=>d.name==='MTS 3'));
 // Category tabs: admins reorder them for everyone; the order must be a permutation of the current categories.
 {const before=(await request('state',null,admin)).data.sections,reversed=[...before].reverse();
  assert.equal((await write('category-order',{sections:reversed})).status,200);
  assert.deepEqual((await request('state',null,admin)).data.sections,reversed);
  assert.equal((await write('category-order',{sections:reversed.slice(1)})).status,400);
  assert.equal((await write('category-order',{sections:[...reversed.slice(1),'Nope']})).status,400);
  assert.equal((await write('category-order',{sections:before},googleSession)).status,403);
  assert.equal((await write('category-order',{sections:before})).status,200);}
 // Category menu: rename, pin and per-category edit access.
 {const st0=(await request('state',null,admin)).data,alice=st0.members[0],bob=st0.members.find(m=>m.section!==alice.section);
  const devs=alice.section,other=bob.section;assert.notEqual(devs,other);
  const aliceCell={memberId:alice.id,day:'2026-12-01',value:'Editor task'},bobCell={memberId:bob.id,day:'2026-12-01',value:'Nope'};
  assert.equal((await write('cells',{cells:[aliceCell]},viewer)).status,403);
  assert.equal((await write('categories/editors',{name:devs,emails:['Viewer@Example.test']},viewer)).status,403);
  assert.equal((await write('categories/editors',{name:devs,emails:['not-an-email']})).status,400);
  assert.equal((await write('categories/editors',{name:devs,emails:['Viewer@Example.test']})).status,200);
  assert.deepEqual((await request('state',null,admin)).data.categoryEditors[devs],['viewer@example.test']);
  const viewerState=(await request('state',null,viewer)).data;assert.deepEqual(viewerState.editableSections,[devs]);assert.equal(viewerState.categoryEditors,undefined);
  assert.equal((await write('cells',{cells:[aliceCell]},viewer)).status,200);
  assert.equal((await write('cells',{cells:[bobCell]},viewer)).status,403);
  assert.equal((await write('cells',{cells:[aliceCell,bobCell]},viewer)).status,403);
  assert.equal((await write('member-format',{id:alice.id,bold:true},viewer)).status,200);
  assert.equal((await write('member-format',{id:bob.id,bold:true},viewer)).status,403);
  assert.equal((await write('member',{id:alice.id,name:'Renamed by editor',teamId:alice.teamId},viewer)).status,403);
  assert.equal((await write('categories/pin',{name:other,pinned:true},viewer)).status,403);
  assert.equal((await write('categories/pin',{name:other,pinned:true})).status,200);
  let st1=(await request('state',null,admin)).data;assert.equal(st1.sections[0],other);assert.deepEqual(st1.pinnedSections,[other]);
  assert.equal((await write('categories/pin',{name:other,pinned:false})).status,200);
  assert.equal((await write('categories/rename',{name:devs,newName:other.toUpperCase()})).status,409);
  assert.equal((await write('categories/rename',{name:devs,newName:'All'})).status,400);
  assert.equal((await write('categories/rename',{name:devs,newName:'Developers'},viewer)).status,403);
  assert.equal((await write('categories/rename',{name:devs,newName:'Developers'})).status,200);
  st1=(await request('state',null,admin)).data;assert.ok(st1.sections.includes('Developers')&&!st1.sections.includes(devs));assert.deepEqual(st1.categoryEditors.Developers,['viewer@example.test']);
  assert.equal((await write('cells',{cells:[aliceCell]},viewer)).status,200);
  assert.equal((await write('categories/rename',{name:'Developers',newName:devs})).status,200);
  assert.equal((await write('categories/editors',{name:devs,emails:[]})).status,200);
  assert.equal((await write('cells',{cells:[aliceCell]},viewer)).status,403);}
 // Employment types are workspace data: seeded defaults, then add, rename and remove.
 assert.deepEqual(st.employmentTypes.map(t=>t.key),['full_time','intern','contract']);
 assert.equal((await write('employment-types',{op:'add',name:'full-TIME'})).status,409);
 assert.equal((await write('employment-types',{op:'add',name:'Part-time'})).status,200);
 st=(await request('state',null,admin)).data;const partTime=st.employmentTypes.find(t=>t.name==='Part-time');assert.equal(partTime.key,'part_time');
 assert.equal((await write('member-profile',{id:late.id,designationId:null,employmentType:'part_time'})).status,200);
 assert.equal((await write('employment-types',{op:'rename',key:'part_time',name:'Part time'})).status,200);
 assert.equal((await write('employment-types',{op:'add',name:'Freelance'},googleSession)).status,403);
 assert.equal((await write('employment-types',{op:'remove',key:'part_time'})).status,200);
 st=(await request('state',null,admin)).data;
 assert.equal(st.members.find(m=>m.id===late.id).employmentType,null);assert.ok(!st.employmentTypes.some(t=>t.key==='part_time'));
 assert.equal((await write('member-access',{id:late.id,role:'admin'})).status,200);
 assert.equal((await request('admin/people',null,admin)).data.people.find(p=>p.id===late.id).access,'admin');
 assert.equal((await write('member-access',{id:late.id,role:'viewer'})).status,200);
 assert.equal((await write('categories',{name:'Temp'})).status,200);
 st=(await request('state',null,admin)).data;const temp=st.teams.find(t=>t.section==='Temp').id;
 assert.equal((await write('members/copy',{ids:[late.id],teamId:temp})).status,200);
 assert.equal((await write('member',{name:'Only Temp',teamId:temp})).status,200);
 assert.equal((await write('categories/delete',{name:'Temp'})).status,400);
 assert.equal((await write('categories/delete',{name:'Temp',moveTo:2})).status,200);
 st=(await request('state',null,admin)).data;
 assert.ok(!st.sections.includes('Temp'));
 assert.equal(st.members.filter(m=>m.name==='Late Joiner').length,1);
 assert.equal(st.members.find(m=>m.name==='Only Temp').teamId,2);
 } finally {await closeDatabase();await database.drop();}
});
