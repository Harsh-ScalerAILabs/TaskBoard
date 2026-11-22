import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../src/db.js';
import {queueChanges,deliverNext,slackClient} from '../src/slack.js';
import {freshDatabase} from './pg.js';
// Runs body with a fresh database holding one member (id 1), then cleans up.
async function withFixture(email,body){
 const database=await freshDatabase(),db=await openDb(database.url);
 try{
  await db.prepare('INSERT INTO members(name,email,teamId) VALUES(?,?,1)').run('Person',email);
  await body(db,await db.prepare('SELECT * FROM members').all());
 }finally{await db.close();await database.drop();}
}
const count=async db=>(await db.prepare('SELECT COUNT(*) AS n FROM notifications').get()).n;
const cell={memberId:1,day:'2026-11-05',value:'New task'};
test('only real changes queue, repeated paste keys collapse and rollback removes events',()=>withFixture('person@example.com',async(db,members)=>{
 await queueChanges(db,members,{'1:2026-11-05':'New task'},[cell],'Lead');assert.equal(await count(db),0);
 await queueChanges(db,members,{},[{...cell,value:'intermediate'},cell],'Lead');assert.equal(await count(db),1);
 assert.equal((await db.prepare('SELECT newValue FROM notifications').get()).newValue,'New task');
 await assert.rejects(db.transaction(async()=>{await queueChanges(db,members,{},[{...cell,day:'2026-11-06'}],'Lead');throw Error('rollback');}),/rollback/);
 assert.equal(await count(db),1);
}));
test('Slack looks up exact email and sends a private plain-text task change',()=>withFixture('person@example.com',async(db,members)=>{
 const calls=[];const responses=[{ok:true,user:{id:'U123'}},{ok:true,channel:{id:'D456'}},{ok:true,ts:'123.45'}];
 const send=slackClient('fake-token',async(url,options)=>{calls.push({url,options});return {ok:true,status:200,json:async()=>responses.shift()};});
 await queueChanges(db,members,{'1:2026-11-05':'Old task'},[{...cell,priority:true}],'Lead');assert.equal(await deliverNext(db,send,100),true);
 assert.ok(calls[0].url.endsWith('users.lookupByEmail?email=person%40example.com'));
 assert.deepEqual(JSON.parse(calls[1].options.body),{users:'U123'});
 const message=JSON.parse(calls[2].options.body);assert.equal(message.channel,'D456');assert.equal(message.mrkdwn,false);assert.match(message.text,/Before: Old task/);assert.match(message.text,/Now: New task/);assert.match(message.text,/Updated by Lead/);assert.match(message.text,/Priority: Yes — HIGH PRIORITY/);
 assert.equal((await db.prepare('SELECT status FROM notifications').get()).status,'sent');assert.equal(await deliverNext(db,send,100000),false);
}));
test('missing email and unmatched Slack accounts are visible blocked messages',async()=>{
 for(const email of ['', 'person@example.com'])await withFixture(email,async(db,members)=>{
  await queueChanges(db,members,{},[cell],'Admin');let calls=0;
  await deliverNext(db,async()=>{calls++;throw Object.assign(Error(),{code:'users_not_found'});},100);
  const event=await db.prepare('SELECT * FROM notifications').get();assert.equal(event.status,'blocked');assert.equal(event.error,email?'users_not_found':'missing_email');assert.equal(calls,email?1:0);
 });
});
test('rate limits defer delivery and failed attempts can be retried later',()=>withFixture('person@example.com',async(db,members)=>{
 await queueChanges(db,members,{},[cell],'Admin');
 const send=slackClient('fake',async()=>({status:429,headers:{get:()=> '120'}}));
 await deliverNext(db,send,100);const row=await db.prepare('SELECT * FROM notifications').get();assert.equal(row.status,'pending');assert.equal(row.nextAttempt,120100);
 assert.equal(await deliverNext(db,async()=>{throw Error('Must not call');},120099),false);
 await deliverNext(db,async()=> 'ok',120100);assert.equal((await db.prepare('SELECT status FROM notifications').get()).status,'sent');
}));
test('active delivery lease prevents concurrent workers from sending twice',()=>withFixture('person@example.com',async(db,members)=>{
 await queueChanges(db,members,{},[cell],'Admin');let release,started;const sending=new Promise(r=>started=r);
 const first=deliverNext(db,()=>{started();return new Promise(resolve=>release=resolve);},100);
 await sending;
 assert.equal(await deliverNext(db,async()=>{throw Error('Duplicate send');},101),false);
 release('ok');await first;
}));
test('priority-only changes notify, unchanged priority does not, removal is recorded',()=>withFixture('person@example.com',async(db,members)=>{
 const before={'1:2026-11-05':'New task'};
 await queueChanges(db,members,before,[{...cell,priority:true}],'Lead');
 let events=await db.prepare('SELECT * FROM notifications').all();assert.equal(events.length,1);assert.equal(events[0].oldPriority,0);assert.equal(events[0].newPriority,1);
 await queueChanges(db,members,before,[{...cell,priority:true}],'Lead',{'1:2026-11-05':true});assert.equal(await count(db),1);
 await queueChanges(db,members,before,[{...cell,priority:false}],'Lead',{'1:2026-11-05':true});events=await db.prepare('SELECT * FROM notifications ORDER BY seq').all();assert.equal(events.length,2);assert.equal(events[1].oldPriority,1);assert.equal(events[1].newPriority,0);
}));
