import {randomUUID} from 'node:crypto';

// Called inside the same transaction as assignments. No message is sent until
// after commit. Repeated cell keys in a paste resolve to the final value only.
export async function queueChanges(db,members,before,cells,actor,beforePriority={}){
 const final=new Map();
 for(const c of cells){const key=`${c.memberId}:${c.day}`;final.set(key,{...final.get(key),...c});}
 for(const [key,cell] of final){
  const old=before[key]||'';
  const oldPriority=Boolean(beforePriority[key]),newPriority=cell.priority??oldPriority;
  if(old===cell.value&&oldPriority===newPriority)continue;
  const member=members.find(m=>m.id===cell.memberId);
  await db.prepare('INSERT INTO notifications(id,memberId,email,day,oldValue,newValue,actor,oldPriority,newPriority) VALUES(?,?,?,?,?,?,?,?,?)')
   .run(randomUUID(),member.id,member.email.trim().toLowerCase(),cell.day,old,cell.value,actor,Number(oldPriority),Number(newPriority));
 }
}
const slackError=(code,retryAfter=0)=>Object.assign(new Error(code),{code,retryAfter});
export function slackClient(token,fetcher=fetch){
 async function call(method,params){
  const lookup=method==='users.lookupByEmail';
  let response;
  try{response=await fetcher(`https://slack.com/api/${method}${lookup?'?'+new URLSearchParams(params):''}`,{
   method:lookup?'GET':'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json; charset=utf-8'},
   ...(lookup?{}:{body:JSON.stringify(params)}),signal:AbortSignal.timeout(10000)
  });}catch{throw slackError('network_error');}
  if(response.status===429)throw slackError('ratelimited',Math.max(1,Number(response.headers.get('retry-after'))||60)*1000);
  if(!response.ok)throw slackError('slack_http_error');
  let data;try{data=await response.json();}catch{throw slackError('invalid_slack_response');}
  if(!data.ok)throw slackError(typeof data.error==='string'&&/^[a-z_]+$/.test(data.error)?data.error:'slack_error');
  return data;
 }
 return async notification=>{
  const result=await call('users.lookupByEmail',{email:notification.email});
  if(!result.user?.id||result.user.deleted||result.user.is_bot)throw slackError('users_not_found');
  const dm=await call('conversations.open',{users:result.user.id});
  if(!dm.channel?.id)throw slackError('invalid_slack_response');
  const text=`Your task for ${notification.day} changed.\n\nBefore: ${notification.oldValue||'Unassigned'}\nNow: ${notification.newValue||'Unassigned'}\nPriority: ${notification.newPriority?'Yes — HIGH PRIORITY':'No'}${notification.oldPriority!==notification.newPriority?` (was ${notification.oldPriority?'Yes':'No'})`:''}\n\nUpdated by ${notification.actor}\nUpdate ID: ${notification.id}`;
  const sent=await call('chat.postMessage',{channel:dm.channel.id,text,mrkdwn:false,parse:'none',unfurl_links:false,unfurl_media:false});
  return sent.ts||'';
 };
}
const blocked=new Set(['users_not_found','missing_scope','invalid_auth','token_revoked','account_inactive','not_authed','cannot_dm_bot']);
export async function deliverNext(db,send,now=Date.now()){
 // Lease prevents two workers from sending the same event concurrently. Expired
 // leases recover after crashes. Slack does not provide exactly-once delivery.
 // SKIP LOCKED lets several app servers share the queue without claiming the same row.
 const job=await db.prepare(`UPDATE notifications SET status='sending',nextAttempt=?,attempts=attempts+1
 WHERE id=(SELECT id FROM notifications WHERE (status='pending' OR status='sending') AND nextAttempt<=? ORDER BY seq LIMIT 1 FOR UPDATE SKIP LOCKED)
 RETURNING *`).get(now+60000,now);
 if(!job)return false;
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(job.email)){
  await db.prepare("UPDATE notifications SET status='blocked',error='missing_email' WHERE id=?").run(job.id);return true;
 }
 try{
  const ts=await send(job);
  await db.prepare("UPDATE notifications SET status='sent',slackTs=?,error=NULL WHERE id=?").run(ts,job.id);
 }catch(error){
  const code=error.code||'delivery_error';
  const status=blocked.has(code)?'blocked':job.attempts>=8?'failed':'pending';
  const delay=Math.max(error.retryAfter||0,Math.min(3600000,15000*2**Math.min(job.attempts,8)));
  await db.prepare('UPDATE notifications SET status=?,error=?,nextAttempt=? WHERE id=?').run(status,code,now+delay,job.id);
 }
 return true;
}
export function startSlackWorker(db,token){
 if(!token)return ()=>{};
 const send=slackClient(token);let stopped=false,timer;
 async function tick(){
  let worked=false;
  try{worked=await deliverNext(db,send);}catch{console.error('Slack notification worker could not update its queue.');}
  if(!stopped){timer=setTimeout(tick,worked?1500:10000);timer.unref();}
 }
 timer=setTimeout(tick,1000);timer.unref();
 return ()=>{stopped=true;clearTimeout(timer);};
}
