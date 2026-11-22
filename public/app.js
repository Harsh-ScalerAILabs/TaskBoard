import './dropdown.js';
import {createPicker} from './datepicker.js';
import {attachResize} from './resize.js';
import {parseClipboard,pasteCells,fillCells,weekOf,edgeSpeed} from './grid.js';
import {createSaveQueue,clearSavedDrafts} from './save-queue.js';
const app=document.querySelector('#app'), modal=document.querySelector('#modal');
// One-time move of saved browser settings from the app's old name, so theme and layouts carry over.
try{for(const key of Object.keys(localStorage))if(key.startsWith('weekly-tracker-')){const next='taskboard-'+key.slice(15);if(localStorage.getItem(next)===null)localStorage.setItem(next,localStorage.getItem(key));localStorage.removeItem(key);}}catch{}
let theme='dark';
try{if(localStorage.getItem('taskboard-theme')==='light')theme='light';}catch{}
document.documentElement.dataset.theme=theme;
// Intro animation in the current theme: plays once on the first load after signing in (the server adds ?signed_in=1).
function signInLoader(){
 const overlay=document.createElement('div');overlay.className='signin-loader';overlay.setAttribute('aria-hidden','true');
 overlay.innerHTML=`<img src="/assets/loader-${theme}.webp?t=${Date.now()}" alt="">`;document.body.append(overlay);
 const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
 setTimeout(()=>{overlay.classList.add('done');setTimeout(()=>overlay.remove(),400);},reduce?300:1400);
}
// Also plays on a hard reload (Cmd/Ctrl+Shift+R): the server marks that page with data-intro.
{const params=new URLSearchParams(location.search),signedIn=params.has('signed_in');if(signedIn){params.delete('signed_in');history.replaceState(null,'',location.pathname+(params.size?'?'+params:'')+location.hash);}if(signedIn||document.documentElement.dataset.intro==='1')signInLoader();}
function themeButton(){return `<button type="button" data-theme-toggle aria-label="Switch to ${theme==='dark'?'light':'dark'} mode">${theme==='dark'?'☀ Light':'☾ Dark'}</button>`;}
document.addEventListener('click',e=>{
 if(!e.target.closest('[data-theme-toggle]'))return;
 theme=theme==='dark'?'light':'dark';document.documentElement.dataset.theme=theme;
 try{localStorage.setItem('taskboard-theme',theme);}catch{}
 document.querySelectorAll('[data-theme-toggle]').forEach(button=>{button.textContent=theme==='dark'?'☀ Light':'☾ Dark';button.setAttribute('aria-label',`Switch to ${theme==='dark'?'light':'dark'} mode`);});
});
let state, section='All teams', query='', sort='manual', week=currentMonday(), autoGroup=true, dragging=null, fill=null;
const drafts=new Map(), enqueueSave=createSaveQueue();
let pendingSaves=0, draftOwner=null;
let detachResize=()=>{};
let dragPoint=null,scrollFrame=0,previewFill=null,finishFill=null;
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function currentMonday(){const d=new Date();d.setDate(d.getDate()-(d.getDay()+6)%7);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
const dateAt=n=>{const d=new Date(week+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
function viewLayout(){
 try{const value=JSON.parse(localStorage.getItem(`taskboard-layout-${state?.user.id}`)||'{}');return {rows:Array.isArray(value.rows)?value.rows:[],columns:Array.isArray(value.columns)&&value.columns.length===7&&new Set(value.columns).size===7&&value.columns.every(n=>Number.isInteger(n)&&n>=0&&n<7)?value.columns:[0,1,2,3,4,5,6]};}catch{return {rows:[],columns:[0,1,2,3,4,5,6]};}
}
function saveViewLayout(value){try{localStorage.setItem(`taskboard-layout-${state.user.id}`,JSON.stringify(value));}catch{} }
const days=()=>viewLayout().columns.map(dateAt);
const tasks=s=>[...new Set(s.split(/[\/\n+]/).map(s=>s.trim()).filter(s=>s&&s!=='-'&&s.toLowerCase()!=='leave'))];
const count=m=>new Set(days().flatMap(d=>tasks(state.assignments[`${m.id}:${d}`]||''))).size;
// Admins edit everything; others only the categories an admin gave them edit access to.
const editable=m=>state.user.role==='admin'||Boolean(state.editableSections?.includes(m.section));
function notice(text){const el=document.querySelector('#notice');el.textContent=text;el.style.display='block';clearTimeout(notice.timer);notice.timer=setTimeout(()=>el.style.display='none',6500);}
async function api(path,body){const res=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,revision:state?.revision})}:{});const data=await res.json();if(!res.ok){if(res.status===401)login();throw Error(data.error);}return data;}
async function load(){try{state=await api('state');if(draftOwner!==null&&draftOwner!==state.user.id)drafts.clear();draftOwner=state.user.id;const focus=gridFocus(),scroller=app.querySelector('.table-wrap'),top=scroller?.scrollTop||0,left=scroller?.scrollLeft||0;render();const next=app.querySelector('.table-wrap');if(next){next.scrollTop=top;next.scrollLeft=left;}restoreFocus(focus);}catch(e){if(!state)login();else notice(e.message);}}
function gridFocus(){
 const input=document.activeElement;
 if(input?.matches('.person'))return {person:input.dataset.person};
 if(!input?.matches('.cell input'))return null;
 return {member:input.parentElement.dataset.member,day:input.parentElement.dataset.day,start:input.selectionStart,end:input.selectionEnd,editing:!input.readOnly};
}
function restoreFocus(focus){
 if(!focus)return;
 if(focus.person){app.querySelector(`.person[data-person="${focus.person}"]`)?.focus({preventScroll:true});return;}
 const input=app.querySelector(`.cell[data-member="${focus.member}"][data-day="${focus.day}"] input`);
 if(input){input.focus({preventScroll:true});if(focus.editing&&input.dataset.editable==='true')input.readOnly=false;input.setSelectionRange(focus.start,focus.end);}
}
function updateSaveStatus(){
 const el=document.querySelector('#save-status');
 if(el)el.textContent=pendingSaves?`Saving ${pendingSaves} change${pendingSaves===1?'':'s'}…`:drafts.size?`${drafts.size} unsaved cell${drafts.size===1?'':'s'}`:'All changes saved';
 const retry=document.querySelector('#retry-drafts');if(retry)retry.hidden=!drafts.size||pendingSaves>0;
}
function mutate(path,body){
 // Snapshot caller input immediately; queued requests use the revision returned
 // by the preceding save, never a revision captured before it finished.
 const payload=structuredClone(body),owner=state?.user.id;
 if(path==='cells')for(const c of payload.cells)drafts.set(`${c.memberId}:${c.day}`,c.value);
 pendingSaves++;updateSaveStatus();
 return enqueueSave(async()=>{
  try{
   if(!state||state.user.id!==owner)throw Error('Sign in with the original account before retrying this edit.');
   const result=await api(path,payload);
   if(path==='cells')clearSavedDrafts(drafts,payload.cells);
   if(state)state.revision=result.revision;
   await load();
   if(result.moves?.length)notice(`${result.moves.length} person moved to their matching task team`);
   return true;
  }catch(e){notice(e.message);await load();return false;}
  finally{pendingSaves--;updateSaveStatus();}
 });
}
const logo=(cls='')=>`<img class="logo logo-on-light ${cls}" src="/assets/logo-black.png" alt="" aria-hidden="true"><img class="logo logo-on-dark ${cls}" src="/assets/logo-white.png" alt="" aria-hidden="true">`;
// Sign-in seam: short chunks on parallel lanes along the tilted edge, each drifting up or down at its own pace.
const SEAM_LANES=[[0,1],[7,.9],[15,.78],[24,.66],[34,.55],[45,.45],[57,.36],[70,.28],[84,.21],[99,.15],[115,.1]],SEAM_CHUNKS=5;
function randomizeSeam(){const r=(min,max)=>min+Math.random()*(max-min);app.querySelectorAll('.seam i').forEach((chunk,i)=>{const[o,a]=SEAM_LANES[i%SEAM_LANES.length],from=r(0,100),shift=r(15,45)*(Math.random()<.5?-1:1),to=Math.min(100,Math.max(0,from+shift));const vars={'--o':o+'px','--a':a,'--len':Math.round(r(24,110))+'px','--from':from.toFixed(1)+'%','--to':to.toFixed(1)+'%','--dur':r(2.5,6.5).toFixed(2)+'s','--delay':(-r(0,6)).toFixed(2)+'s','--fade':(.5+i*.018).toFixed(2)+'s'};for(const[k,v]of Object.entries(vars))chunk.style.setProperty(k,v);});}
function login(){detachResize();state=null;app.innerHTML=`<div class="login-page"><div class="seam" aria-hidden="true">${"<i></i>".repeat(SEAM_LANES.length*SEAM_CHUNKS)}</div><section class="login-intro"><img class="login-intro-logo" src="/assets/banner.png" alt="TaskBoard"><p class="login-eyebrow">Team allocation, week by week</p><h2>Who is on what, every day.</h2><p class="login-lede">One shared weekly sheet for the whole team.</p><ul class="login-features"><li><strong>Weekly grid</strong><span>Plan tasks by person and day.</span></li><li><strong>Priorities</strong><span>Star what matters most.</span></li><li><strong>Access</strong><span>Admins edit, everyone views.</span></li><li><strong>History</strong><span>Every change tracked, CSV export.</span></li></ul></section><section class="login-panel"><div class="login"><h1>Sign in</h1><p>Use your Scaler AI Labs Google account to continue.</p><a class="button primary google-signin" href="/api/auth/google"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M21.35 11.1H12v2.98h5.35c-.23 1.45-1.66 4.25-5.35 4.25-3.22 0-5.85-2.67-5.85-5.96S8.78 6.41 12 6.41c1.83 0 3.06.78 3.76 1.45l2.56-2.47C16.68 3.85 14.55 2.9 12 2.9 6.98 2.9 2.9 6.98 2.9 12s4.08 9.1 9.1 9.1c5.25 0 8.74-3.69 8.74-8.89 0-.6-.07-1.05-.15-1.51z"/></svg>Sign in with Google</a><p class="error" role="alert"></p><p class="login-note">Access is limited to scalerailabs.com accounts.</p></div></section></div>`;
 randomizeSeam();
 const params=new URLSearchParams(location.search),authError=params.get('auth_error');
 if(authError){app.querySelector('.error').textContent=authError;params.delete('auth_error');history.replaceState(null,'',location.pathname+(params.size?'?'+params:'')+location.hash);}
}
const beforeJoin=(m,d)=>Boolean(m.joinedOn&&d<m.joinedOn);
const joinLabel=d=>new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
function cellHtml(m,d){
 // Days before someone joined are blank, darkened and locked — no placeholder dash.
 if(beforeJoin(m,d))return `<td class="cell before-join" data-member="${m.id}" data-day="${d}" title="${escape(m.name)} joined on ${joinLabel(m.joinedOn)}"><input readonly tabindex="-1" data-editable="false" aria-label="${escape(m.name)} ${d}, before join date" value=""><span class="row-resize" data-row-resize="${m.id}" aria-hidden="true"></span></td>`;
 return `<td class="cell ${state.priorities?.[`${m.id}:${d}`]?'priority-cell':''}" data-member="${m.id}" data-day="${d}"><input readonly data-editable="${editable(m)}" title="${state.priorities?.[`${m.id}:${d}`]?'Priority · ':''}${editable(m)?'Double-click to edit':'Read-only'}" aria-label="${escape(m.name)} ${d}" value="${escape(drafts.get(`${m.id}:${d}`)??state.assignments[`${m.id}:${d}`]??'')}" placeholder="—">${editable(m)?`<button class="priority-toggle" aria-pressed="${Boolean(state.priorities?.[`${m.id}:${d}`])}" aria-label="Toggle priority for ${escape(m.name)} ${d}" title="${state.priorities?.[`${m.id}:${d}`]?'Remove priority':'Mark as priority'}">${state.priorities?.[`${m.id}:${d}`]?'★':'☆'}</button>`:state.priorities?.[`${m.id}:${d}`]?'<span class="priority-mark" aria-label="Priority">★</span>':''}${editable(m)?'<button class="fill" tabindex="-1" aria-label="Drag to fill assignment"></button>':''}<span class="row-resize" data-row-resize="${m.id}" aria-hidden="true"></span></td>`;
}
// Fill and paste skip days before a person joined.
const joinable=cells=>cells.filter(c=>!beforeJoin(state.members.find(m=>m.id===c.memberId)||{},c.day));
function visible(){let rows=state.members.filter(m=>(section==='All teams'||m.section===section)&&(!query||[m.name,m.email,...days().map(d=>state.assignments[`${m.id}:${d}`]||'')].join(' ').toLowerCase().includes(query.toLowerCase())));if(sort==='manual'&&state.user.role!=='admin'){const order=viewLayout().rows,rank=new Map(order.map((id,i)=>[id,i]));rows.sort((a,b)=>(rank.get(a.id)??order.length)-(rank.get(b.id)??order.length));}if(sort==='az')rows.sort((a,b)=>a.name.localeCompare(b.name));if(sort==='load')rows.sort((a,b)=>count(b)-count(a)||a.name.localeCompare(b.name));return rows;}
function render(){detachResize();const isAdmin=state.user.role==='admin';if(location.hash==='#access'){accessPage();return;}if(isAdmin&&location.hash==='#admin'){peoplePage();return;}if(isAdmin&&location.hash==='#posts'){postsPage();return;}if(isAdmin&&location.hash==='#types'){typesPage();return;}const admin=isAdmin,rows=visible(),dates=days();
app.innerHTML=(`<main class="sheet">
<header><h1 class="brand"><a class="brand-link" href="/" title="Reload TaskBoard">${logo()}<span>TaskBoard</span></a></h1><span class="spacer"></span>${themeButton()}${admin?'':'<button id="access-page">Access</button>'}${admin?'<a class="button" id="admin-dashboard" href="#admin">Admin dashboard</a>':''}${admin?'<button id="add-member">＋ Add people</button>':''}<details class="more"><summary aria-label="More options">···</summary><div class="menu">
<label>Sort<select id="sort"><option value="manual">Manual order</option><option value="az" ${sort==='az'?'selected':''}>Name A–Z</option><option value="load" ${sort==='load'?'selected':''}>Most tasks</option></select></label>
<label class="toggle"><input id="auto-group" type="checkbox" ${autoGroup?'checked':''}> Group matching tasks</label>
<button id="reset-layout">Reset my row and column order</button><button id="export">Export CSV</button><button id="refresh">Refresh</button>${state.passwordLogin?'<button id="password">Change password</button>':''}<button id="logout">Sign out</button></div></details></header>
<nav class="tabs" aria-label="Sections">${['All teams',...tabSections()].map(s=>`<button class="tab ${section===s?'active':''}" data-section="${escape(s)}"${s==='All teams'?'':` title="Drag to reorder${admin?' · right-click for options':''}"`} aria-current="${section===s?'page':'false'}">${state.pinnedSections?.includes(s)?'<svg class="tab-pin" viewBox="0 0 24 24" width="12" height="12" role="img" aria-label="Pinned"><path d="M15 3.5 20.5 9l-2.2.9-3.4 3.4-.6 4.2-1.4 1.4-3.5-3.5-4.9 4.9-.7-.7 4.9-4.9-3.5-3.5 1.4-1.4 4.2-.6 3.4-3.4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>':''}${s==='All teams'?'All':escape(s)}</button>`).join('')}${admin?'<button id="add-category" class="tab tab-add" aria-label="Add category" title="Add category">+</button>':''}</nav>
<div class="toolbar"><input class="search" id="search" placeholder="Search…" aria-label="Search people or tasks" value="${escape(query)}"><span class="spacer"></span><div class="week"><button id="previous" aria-label="Previous week">‹</button><button id="pick-date" aria-label="Choose week from calendar">${new Date(week+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'})} – ${new Date(dateAt(6)+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'})}</button><button id="next" aria-label="Next week">›</button></div></div>
<div class="table-wrap"><table aria-label="Weekly task assignments"><colgroup><col class="name-column">${dates.map(()=>'<col class="day-column">').join('')}</colgroup><thead><tr><th>Name<span class="column-resize" data-column-resize="0" role="separator" aria-orientation="vertical" aria-label="Resize name column" aria-valuemin="150" aria-valuemax="800" tabindex="0"></span></th>${dates.map((d,i)=>`<th draggable="true" data-day-column="${viewLayout().columns[i]}" title="Drag to reorder this column">${new Date(d+'T12:00:00').toLocaleDateString('en-US',{weekday:'short'})} <small>${new Date(d+'T12:00:00').getDate()}</small><span class="column-resize" data-column-resize="${i+1}" role="separator" aria-orientation="vertical" aria-label="Resize ${d} column" aria-valuemin="100" aria-valuemax="800" tabindex="0"></span></th>`).join('')}</tr></thead><tbody>${rows.map(m=>`<tr data-member="${m.id}"><td class="person" tabindex="0" aria-keyshortcuts="Meta+B Control+B" draggable="${sort==='manual'&&!query}" data-person="${m.id}" title="${editable(m)?'Double-click name, then ⌘B or Ctrl+B for bold. Enter to edit details.':'Team member'}"><span class="person-name ${m.nameBold?'name-bold':''}">${escape(m.name)}</span>${editable(m)?`<button class="person-edit" aria-label="Edit ${escape(m.name)} details" title="Edit person">✎</button>`:''}<span class="row-resize" data-row-resize="${m.id}" role="separator" aria-orientation="horizontal" aria-label="Resize ${escape(m.name)} row" aria-valuemin="32" aria-valuemax="400" tabindex="0"></span></td>${dates.map(d=>cellHtml(m,d)).join('')}</tr>`).join('')}</tbody></table>${!rows.length?'<div class="empty">No people found.</div>':''}</div>
<footer><span id="save-status" role="status">All changes saved</span><button id="retry-drafts" hidden>Save unsaved cells</button><span class="spacer"></span></footer></main>`);
detachResize=attachResize(app.querySelector('.table-wrap'),state.user.id);
app.querySelectorAll('[data-section]').forEach(b=>b.onclick=()=>{section=b.dataset.section;render();});
document.querySelector('#search').oninput=e=>{query=e.target.value;const pos=e.target.selectionStart;render();const field=document.querySelector('#search');field.focus();field.setSelectionRange(pos,pos);};
document.querySelector('#reset-layout').onclick=()=>{saveViewLayout({rows:[],columns:[0,1,2,3,4,5,6]});render();};
document.querySelector('#sort').onchange=e=>{sort=e.target.value;render();};
document.querySelector('#auto-group').onchange=e=>autoGroup=e.target.checked;
document.querySelector('#pick-date').onclick=e=>weekPicker.toggle(e.currentTarget,{value:week,onPick:day=>{week=weekOf(day);render();}});
document.querySelector('#previous').onclick=()=>{week=dateAt(-7);render();};document.querySelector('#next').onclick=()=>{week=dateAt(7);render();};document.querySelector('#refresh').onclick=load;
document.querySelector('#retry-drafts').onclick=()=>{const cells=[...drafts].map(([key,value])=>{const [id,day]=key.split(':');return {memberId:Number(id),day,value};});if(cells.length)mutate('cells',{cells,autoGroup});};
updateSaveStatus();
document.querySelector('#access-page')?.addEventListener('click',accounts);
if(state.passwordLogin)document.querySelector('#password').onclick=passwordForm;
document.querySelector('#logout').onclick=async()=>{if(pendingSaves){notice('Wait for saving to finish before signing out.');return;}if(drafts.size){notice('Save your unsaved cells before signing out.');return;}await api('logout',{});login();};document.querySelector('#export').onclick=exportCsv;
bindTabDrag(app.querySelector('.tabs'));
if(admin){document.querySelector('#add-member').onclick=peoplePicker;document.querySelector('#add-category').onclick=categoryForm;app.querySelectorAll('[data-section]').forEach(tab=>tab.addEventListener('contextmenu',e=>{const name=tab.dataset.section;if(name==='All teams')return;e.preventDefault();tabMenu(e,tab,name);}));}
app.querySelectorAll('.cell input').forEach(input=>{
 const c=input.parentElement,key=`${c.dataset.member}:${c.dataset.day}`,allowed=input.dataset.editable==='true';
 const beginEdit=()=>{if(!allowed||fill)return;input.focus();input.readOnly=false;input.setSelectionRange(input.value.length,input.value.length);};
 input.onfocus=()=>{input.readOnly=true;};
 input.ondblclick=beginEdit;
 input.oninput=()=>{if(input.readOnly)return;if(input.value===(state.assignments[key]||''))drafts.delete(key);else drafts.set(key,input.value);updateSaveStatus();};
 input.onchange=()=>{if(allowed&&input.value!==(state.assignments[key]||''))mutate('cells',{cells:[{memberId:Number(c.dataset.member),day:c.dataset.day,value:input.value}],autoGroup});};
 input.onblur=()=>{input.readOnly=true;};
 input.onkeydown=e=>{
  if(e.key==='Escape'){drafts.delete(key);updateSaveStatus();input.value=state.assignments[key]||'';input.blur();}
  if(e.key==='Enter'){e.preventDefault();if(!input.readOnly)input.blur();}
 };
 input.onpaste=e=>{
  const text=e.clipboardData.getData('text');if(!allowed)return;
  if(!input.readOnly&&!/[\t\n\r]/.test(text))return;
  e.preventDefault();
  try{const cells=joinable(pasteCells(rows,dates,Number(c.dataset.member),c.dataset.day,parseClipboard(text),editable));if(cells.length)mutate('cells',{cells,autoGroup});}catch(error){notice(error.message);}
 };
});
app.querySelectorAll('.priority-toggle').forEach(button=>{
 button.onpointerdown=e=>e.preventDefault();
 button.onclick=async()=>{const cell=button.parentElement,key=`${cell.dataset.member}:${cell.dataset.day}`;button.disabled=true;await mutate('cells',{cells:[{memberId:Number(cell.dataset.member),day:cell.dataset.day,value:cell.querySelector('input').value,priority:!Boolean(state.priorities?.[key])}],autoGroup:false});};
});
previewFill=cell=>{
 if(!fill||!cell)return;
 const end={memberId:Number(cell.dataset.member),day:cell.dataset.day};
 if(fill.end?.memberId===end.memberId&&fill.end?.day===end.day)return;
 fill.end=end;clearFillPreview();
 try{for(const c of joinable(fillCells(rows,dates,fill,end,editable)))app.querySelector(`.cell[data-member="${c.memberId}"][data-day="${c.day}"]`)?.classList.add('fill-preview');}
 catch{cell.classList.add('fill-invalid');}
};
finishFill=()=>{
 if(!fill)return;
 const start=fill;fill=null;stopAutoScroll();clearFillPreview();
 try{const cells=joinable(fillCells(rows,dates,start,start.end||start,editable)).map(c=>({...c,priority:start.priority}));if(cells.length)mutate('cells',{cells,autoGroup});}
 catch(error){notice(error.message);}
};
app.querySelectorAll('.fill').forEach(handle=>handle.onpointerdown=e=>{
 e.preventDefault();const c=handle.parentElement;
 fill={memberId:Number(c.dataset.member),day:c.dataset.day,value:c.querySelector('input').value,priority:Boolean(state.priorities?.[`${c.dataset.member}:${c.dataset.day}`])};
 previewFill(c);trackDrag(e);
});
app.querySelectorAll('.cell').forEach(cell=>cell.onpointerenter=()=>previewFill(cell));
app.querySelectorAll('.person').forEach(el=>{
 const member=state.members.find(m=>m.id===Number(el.dataset.person));
 el.ondblclick=e=>{if(e.target.closest('button,[data-row-resize]'))return;el.focus();const range=document.createRange();range.selectNodeContents(el.querySelector('.person-name'));const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);};
 el.onkeydown=async e=>{
  if(e.target!==el)return;
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='b'){
   e.preventDefault();if(!editable(member)||e.repeat||el.dataset.saving)return;
   el.dataset.saving='true';await mutate('member-format',{id:member.id,bold:!Boolean(member.nameBold)});delete el.dataset.saving;
  }else if(e.key==='Enter'&&editable(member)){e.preventDefault();memberForm(member);}
 };
 const edit=el.querySelector('.person-edit');if(edit){edit.onclick=e=>{e.stopPropagation();memberForm(member);};edit.ondblclick=e=>e.stopPropagation();}
 el.ondragend=()=>{dragging=null;stopAutoScroll();};el.ondragstart=e=>{if(e.target.closest('[data-row-resize]')||document.body.classList.contains('resizing-row')){e.preventDefault();return;}trackDrag(e);dragging=Number(el.dataset.person);e.dataTransfer.setData('text/plain',String(dragging));};
});
app.querySelectorAll('tr[data-member]').forEach(tr=>{
 tr.ondragover=e=>{if(dragging)e.preventDefault();};
 tr.ondrop=e=>{
  e.preventDefault();if(!dragging)return;const target=Number(tr.dataset.member);
  if(target!==dragging){
   if(admin){const ids=state.members.map(m=>m.id).filter(id=>id!==dragging);ids.splice(ids.indexOf(target),0,dragging);mutate('reorder',{ids});}
   else{const layout=viewLayout(),ids=rows.map(m=>m.id).filter(id=>id!==dragging);ids.splice(ids.indexOf(target),0,dragging);layout.rows=[...ids,...layout.rows.filter(id=>!ids.includes(id))];saveViewLayout(layout);render();}
  }
  dragging=null;stopAutoScroll();
 };
});
let draggedColumn=null;
app.querySelectorAll('[data-day-column]').forEach(th=>{
 th.ondragstart=e=>{if(e.target.closest('[data-column-resize]')||document.body.classList.contains('resizing-column')){e.preventDefault();return;}draggedColumn=Number(th.dataset.dayColumn);e.dataTransfer.setData('text/plain',String(draggedColumn));e.dataTransfer.effectAllowed='move';};
 th.ondragover=e=>{if(draggedColumn!==null)e.preventDefault();};
 th.ondrop=e=>{e.preventDefault();if(draggedColumn===null)return;const target=Number(th.dataset.dayColumn);if(target===draggedColumn){draggedColumn=null;return;}const layout=viewLayout();layout.columns=layout.columns.filter(i=>i!==draggedColumn);layout.columns.splice(layout.columns.indexOf(target)<0?layout.columns.length:layout.columns.indexOf(target),0,draggedColumn);draggedColumn=null;saveViewLayout(layout);render();};
 th.ondragend=()=>draggedColumn=null;
});

}
window.addEventListener('beforeunload',e=>{if(drafts.size||pendingSaves){e.preventDefault();e.returnValue='';}});
function clearFillPreview(){app.querySelectorAll('.fill-preview,.fill-invalid').forEach(c=>c.classList.remove('fill-preview','fill-invalid'));}
document.addEventListener('click',e=>{
 const menu=app.querySelector('.more[open]');
 if(!menu||e.target.closest('.dropdown-list'))return;
 if(!menu.contains(e.target)||e.target.closest('.menu button:not(.dropdown-trigger)'))menu.open=false;
});
document.addEventListener('pointerup',()=>{if(fill)finishFill?.();stopAutoScroll();});
document.addEventListener('pointercancel',()=>{fill=null;stopAutoScroll();clearFillPreview();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const menu=app.querySelector('.more');if(menu)menu.open=false;}if(e.key==='Escape'&&fill){fill=null;stopAutoScroll();clearFillPreview();}});
function form(title,fields,submit){modal.innerHTML=`<h2>${title}</h2><form>${fields}<div class="actions"><button type="button" id="cancel">Cancel</button><button class="primary">Save</button></div><p class="error" role="alert"></p></form>`;modal.showModal();modal.querySelector('#cancel').onclick=()=>modal.close();modal.querySelector('form').onsubmit=async e=>{e.preventDefault();const data=Object.fromEntries(new FormData(e.target)),button=e.target.querySelector('button.primary');button.disabled=true;try{if(await submit(data))modal.close();}finally{button.disabled=false;}};}
const teamOptions=id=>state.teams.map(t=>`<option value="${t.id}" ${t.id===id?'selected':''}>${escape(t.section===t.name?t.section:t.name)}</option>`).join('');
function memberForm(m={},{withAccess=false}={}){const admin=state.user.role==='admin';form(m.id?'Edit person':'New member',`<label>Name<input name="name" required maxlength="200" value="${escape(m.name||'')}"></label><label>Email<input name="email" type="email" maxlength="254" value="${escape(m.email||'')}"${admin?` placeholder="name@${escape(state.allowedDomain)}"`:''}></label><label>Section<select name="teamId">${admin?teamOptions(m.teamId??state.teams.find(t=>t.section===section)?.id):state.teams.filter(t=>t.id===m.teamId).map(t=>`<option value="${t.id}">${escape(t.name)}</option>`).join('')}</select></label>${admin?`<div class="form-row"><label>Post<select name="designationId">${postOptions(m.designationId)}</select></label><label>Type<select name="employmentType">${typeOptions(m.employmentType)}</select></label></div>`:''}${admin?`<label>Joined on<input name="joinedOn" type="date" value="${escape(m.id?(m.joinedOn||''):(m.joinedOn||localToday()))}"></label>`:''}${withAccess?'<label>Access<select name="access"><option value="viewer">Non-admin</option><option value="admin">Admin</option></select></label>':''}${admin?'<p>Days before the join date appear blank and can’t be edited. Post and type are visible only to admins.</p>':''}`,v=>mutate('member',{...v,teamId:Number(v.teamId),id:m.id}));}
function userForm(){form('Add admin',`<label>Name<input name="name" required></label><label>Email<input name="email" type="email" required${state.passwordLogin?'':` placeholder="name@${escape(state.allowedDomain)}"`}></label>${state.passwordLogin?'<label>Temporary password<input name="password" type="password" minlength="12" required autocomplete="new-password"></label>':''}<p>This account will have Admin access${state.passwordLogin?'':' and signs in with Google'}. Everyone else is Non-admin by default.</p>`,v=>mutate('users',{...v,role:'admin'}));}
function addAdmin(users){
 const candidates=users.filter(u=>u.role!=='admin');
 if(!candidates.length){userForm();return;}
 form('Add admin',`<label>Existing account<select name="id">${candidates.map(u=>`<option value="${u.id}">${escape(u.name)} · ${escape(u.email)}</option>`).join('')}</select></label><p>Grant Admin access to this account. Everyone else remains Non-admin by default.</p>`,v=>mutate('user-access',{id:Number(v.id),role:'admin'}));
 const create=document.createElement('button');create.type='button';create.textContent='Create new admin account';
 create.onclick=()=>{modal.close();userForm();};modal.querySelector('.actions').prepend(create);
}

async function audit(){try{const events=await api('audit');modal.innerHTML=`<h2>Workspace activity</h2>${events.map(a=>`<div class="audit-item">${escape(a.actorName)} · ${escape(a.action.replace('/api/',''))}<small>${escape(a.created)} UTC</small></div>`).join('')||'<p>No edits yet.</p>'}<div class="actions"><button id="close">Close</button></div>`;modal.querySelector('#close').onclick=()=>modal.close();modal.showModal();}catch(e){notice(e.message);}}
function exportCsv(){const safe=v=>{v=String(v);if(/^[=+@\-]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"';};const admin=state.user.role==='admin',extra=m=>admin?[postName(m.designationId),typeName(m.employmentType)]:[];const data=[['Name','Email','Team',...(admin?['Post','Type']:[]),...days()],...visible().map(m=>[m.name,m.email,state.teams.find(t=>t.id===m.teamId).name,...extra(m),...days().map(d=>(state.priorities?.[`${m.id}:${d}`]?'[PRIORITY] ':'')+(state.assignments[`${m.id}:${d}`]||''))])];const url=URL.createObjectURL(new Blob([data.map(row=>row.map(safe).join(',')).join('\r\n')],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download=`allocations-${week}.csv`;a.click();URL.revokeObjectURL(url);}
load();

function passwordForm(){form('Change your password',`<label>Current password<input name="currentPassword" type="password" autocomplete="current-password" required></label><label>New password<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="1024" required></label><p>Other signed-in sessions will be signed out.</p>`,v=>mutate('password',v));}
function accounts(){location.hash='access';}
window.addEventListener('hashchange',()=>{if(state)render();});
let accessRequest=0;
async function accessPage(){
 const request=++accessRequest,admin=state.user.role==='admin';
 app.innerHTML=withSidebar(`<main class="sheet access-page"><header>${admin?'':'<button id="back-tasks">← Weekly tasks</button>'}<h1>Access</h1><span class="spacer"></span>${themeButton()}</header><h2>Workspace permissions</h2><p>Your access: <strong>${admin?'Admin':'Non-admin'}</strong></p><div class="access-roles"><section><h3>Admin</h3><p>Edit tasks, people and sections. Manage accounts and permissions. Rearrange rows and columns.</p></section><section><h3>Non-admin · default</h3><p>Everyone who is not an admin has this access automatically. View tasks and rearrange rows, columns and table sizes in your own browser. Task content, people and workspace access stay read-only.</p></section></div><div class="access-heading"><h2>${admin?'Admins':'Your account'}</h2>${admin?'<button class="primary" id="new-account">＋ Add admin</button>':''}</div><div id="access-accounts" aria-live="polite">Loading…</div></main>`,'access');bindSidebar();
 app.querySelector('#back-tasks')?.addEventListener('click',()=>location.hash='');
 if(admin)app.querySelector('#new-account').disabled=true;
 try{
  const users=admin?await api('users'):[state.user];
  if(location.hash!=='#access'||request!==accessRequest||!state)return;
  if(admin){const add=app.querySelector('#new-account');add.disabled=false;add.onclick=()=>addAdmin(users);}
  app.querySelector('#access-accounts').innerHTML=(admin?users.filter(u=>u.role==='admin'):users).map(u=>`<div class="access-account"><div><strong>${escape(u.name)}</strong><small>${escape(u.email)}</small></div><span class="access-badge">${u.role==='admin'?'Admin':'Non-admin'}</span>${admin?`<button data-account="${u.id}">Remove admin</button>`:''}</div>`).join('');
  app.querySelectorAll('[data-account]').forEach(button=>button.onclick=()=>{
   const u=users.find(u=>u.id===Number(button.dataset.account));
   form('Remove admin access',`<p>${escape(u.name)} · ${escape(u.email)}</p><p>This account will return to the default Non-admin access and be signed out of existing sessions.</p>`,()=>mutate('user-access',{id:u.id,role:'viewer'}));modal.querySelector('button.primary').textContent='Remove admin';
  });
 }catch(error){if(location.hash==='#access'&&request===accessRequest){const list=app.querySelector('#access-accounts');if(list)list.textContent=error.message;}}
}

async function notifications(){
 try{
 const result=await api('notifications');
 modal.innerHTML=`<h2>Slack notifications</h2><p>${result.configured?'Connected to Slack. Changes are sent as private messages using each person’s email.':'Not connected yet. Set SLACK_BOT_TOKEN on the server to enable delivery. Saved changes will remain queued.'}</p>${result.missingEmails?`<p>${result.missingEmails} people have no email. Add their Slack account email by editing their name.</p>`:''}<p>${result.counts.map(c=>`${c.count} ${escape(c.status)}`).join(' · ')||'No notifications yet.'}</p>${result.items.map(n=>`<div class="audit-item"><strong>${escape(n.name)}</strong><small>${escape(n.day)} · ${escape(n.status)}${n.error?' · '+escape(n.error):''}</small>${['blocked','failed'].includes(n.status)?`<button data-retry="${n.id}">Retry</button>`:''}</div>`).join('')}<div class="actions"><button id="close-notifications">Close</button></div>`;
 if(!modal.open)modal.showModal();modal.querySelector('#close-notifications').onclick=()=>modal.close();
 modal.querySelectorAll('[data-retry]').forEach(button=>button.onclick=async()=>{button.disabled=true;if(await mutate('notifications/retry',{id:button.dataset.retry}))await notifications();else button.disabled=false;});
 }catch(error){notice(error.message);}
}

function stopAutoScroll(){cancelAnimationFrame(scrollFrame);scrollFrame=0;dragPoint=null;}
function trackDrag(e){
 dragPoint={x:e.clientX,y:e.clientY};
 if(!scrollFrame)scrollFrame=requestAnimationFrame(autoScroll);
}
function pointedCell(wrapper){
 const rect=wrapper.getBoundingClientRect(),head=wrapper.querySelector('thead').getBoundingClientRect();
 const name=wrapper.querySelector('th').getBoundingClientRect();
 const x=Math.max(name.right+2,Math.min(rect.right-3,dragPoint.x)),y=Math.max(head.bottom+2,Math.min(rect.bottom-3,dragPoint.y));
 return document.elementFromPoint(x,y)?.closest('.cell');
}
function autoScroll(){
 scrollFrame=0;
 if((!fill&&!dragging)||!dragPoint)return;
 const wrapper=app.querySelector('.table-wrap');if(!wrapper)return;
 const rect=wrapper.getBoundingClientRect();
 wrapper.scrollTop+=edgeSpeed(dragPoint.y,rect.top+38,rect.bottom);
 wrapper.scrollLeft+=edgeSpeed(dragPoint.x,rect.left,rect.right);
 if(fill)previewFill?.(pointedCell(wrapper));
 scrollFrame=requestAnimationFrame(autoScroll);
}
document.addEventListener('pointermove',e=>{if(fill){trackDrag(e);const wrapper=app.querySelector('.table-wrap');if(wrapper)previewFill?.(pointedCell(wrapper));}});
document.addEventListener('dragover',e=>{if(dragging)trackDrag(e);});
window.addEventListener('blur',()=>{fill=null;dragging=null;stopAutoScroll();clearFillPreview();});
const weekPicker=createPicker({mode:'week'});

function categoryForm(){
 form('New category','<label>Name<input name="name" maxlength="60" placeholder="Category name" required autofocus></label>',async value=>{
  const name=value.name.normalize('NFKC').trim().replace(/\s+/g,' ');
  if(!await mutate('categories',{name}))return false;
  section=name;query='';render();app.querySelector('.tab.active')?.scrollIntoView({block:'nearest',inline:'nearest'});return true;
 });
}
function confirmPeopleTransfer(people,targetId){
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');dialog.className='transfer-dialog';
  dialog.setAttribute('aria-labelledby','transfer-title');
  const destination=state.teams.find(t=>t.id===targetId)?.name||'';
  dialog.innerHTML=`<h2 id="transfer-title">Copy or move existing members?</h2><p>Add ${people.length===1?escape(people[0].name):`${people.length} members`} to <strong>${escape(destination)}</strong>.</p><form><fieldset class="people-transfer"><legend>What happens to the previous section?</legend><label><input type="radio" name="transfer" value="copy" checked> Copy — keep them in their previous section</label><label><input type="radio" name="transfer" value="move"> Move — remove them from their previous section</label><p id="transfer-help">Copies include current tasks and priorities. Each copy can be edited separately.</p></fieldset><div class="actions"><button type="button" data-back>Back</button><button class="primary" data-confirm>Copy members</button></div></form>`;
  document.body.append(dialog);
  dialog.querySelectorAll('[name=transfer]').forEach(input=>input.onchange=()=>{
   const copy=input.value==='copy';
   dialog.querySelector('#transfer-help').textContent=copy?'Copies include current tasks and priorities. Each copy can be edited separately.':'Selected people leave their previous section. Their tasks and priorities move with them.';
   dialog.querySelector('[data-confirm]').textContent=copy?'Copy members':'Move members';
  });
  dialog.querySelector('[data-back]').onclick=()=>dialog.close();
  dialog.querySelector('form').onsubmit=e=>{e.preventDefault();dialog.close(dialog.querySelector('[name=transfer]:checked').value);};
  dialog.addEventListener('close',()=>{const action=dialog.returnValue;dialog.remove();resolve(['copy','move'].includes(action)?action:null);},{once:true});
  dialog.showModal();
 });
}
function peoplePicker(){
 let target=state.teams.find(t=>t.section===section)?.id||state.teams[0]?.id;
 const selected=new Set();let search='',source='';
 modal.innerHTML=`<h2>Add people</h2><form id="people-form"><label>Add to category<select id="people-category">${teamOptions(target)}</select></label><label>Import from specialization<select id="people-source"><option value="">All specializations</option>${state.sections.map(s=>`<option value="${escape(s)}">${escape(s)}</option>`).join('')}</select></label><label>Search people<input id="people-search" type="search" placeholder="Name or email" autocomplete="off"></label><div class="people-select-toolbar"><span id="people-count" role="status">0 selected</span><button id="select-visible" type="button">Select results</button><button id="clear-selection" type="button">Clear</button></div><div id="people-results" class="people-results"></div><div class="actions"><button type="button" id="new-member">＋ New member</button><span class="spacer"></span><button type="button" id="people-cancel">Cancel</button><button class="primary" id="add-selected" disabled>Add selected</button></div></form>`;
 modal.showModal();
 const results=()=>state.members.filter(m=>(!source||m.section===source)&&[m.name,m.email].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
 const update=()=>{
  const visibleIds=new Set(results().map(m=>m.id)),hidden=[...selected].filter(id=>!visibleIds.has(id)).length;
  modal.querySelector('#people-count').textContent=`${selected.size} selected${hidden?` (${hidden} in other results)`:''}`;
  const button=modal.querySelector('#add-selected');button.disabled=!selected.size;button.textContent=selected.size?`Add ${selected.size} ${selected.size===1?'person':'people'}`:'Add selected';
 };
 const draw=()=>{
  const people=results();
  modal.querySelector('#people-results').innerHTML=people.map(m=>`<label class="people-option"><input type="checkbox" data-select-person="${m.id}" ${selected.has(m.id)?'checked':''}><span><strong>${escape(m.name)}</strong><small>${escape(m.email||'No email')} · ${escape(m.section)}</small></span>${m.teamId===target?'<small>Already here</small>':''}</label>`).join('')||'<p class="empty">No matching people. Use New member to add someone.</p>';
  modal.querySelectorAll('[data-select-person]').forEach(input=>input.onchange=()=>{const id=Number(input.dataset.selectPerson);if(input.checked)selected.add(id);else selected.delete(id);update();});update();
 };
 modal.querySelector('#people-source').onchange=e=>{source=e.target.value;draw();};
 modal.querySelector('#people-search').oninput=e=>{search=e.target.value;draw();};
 modal.querySelector('#people-category').onchange=e=>{target=Number(e.target.value);draw();};
 modal.querySelector('#select-visible').onclick=()=>{for(const m of results())selected.add(m.id);draw();};
 modal.querySelector('#clear-selection').onclick=()=>{selected.clear();draw();};
 modal.querySelector('#people-cancel').onclick=()=>modal.close();
 modal.querySelector('#new-member').onclick=()=>{modal.close();memberForm({teamId:target});};
 modal.querySelector('#people-form').onsubmit=async e=>{
  e.preventDefault();if(!selected.size)return;
  const targetId=target,people=state.members.filter(m=>selected.has(m.id)&&m.teamId!==targetId),ids=people.map(m=>m.id);
  if(!ids.length){notice('Selected people are already in this category.');return;}
  const action=await confirmPeopleTransfer(people,targetId);if(!action)return;
  e.target.querySelectorAll('button,input,select').forEach(el=>el.disabled=true);
  if(await mutate(`members/${action}`,{ids,teamId:targetId})){section=state.teams.find(t=>t.id===targetId).section;query='';modal.close();render();}
  else{e.target.querySelectorAll('button,input,select').forEach(el=>el.disabled=false);draw();}
 };
 draw();modal.querySelector('#people-search').focus();
}

// ---------- Admin-only: sidebar, team members dashboard and posts ----------
const typeName=key=>state.employmentTypes?.find(t=>t.key===key)?.name||'';
const postName=id=>state.designations?.find(d=>d.id===id)?.name||'';
const postOptions=selected=>`<option value="">Not set</option>${(state.designations||[]).map(d=>`<option value="${d.id}" ${d.id===selected?'selected':''}>${escape(d.name)}</option>`).join('')}`;
const typeOptions=selected=>`<option value="">Not set</option>${(state.employmentTypes||[]).map(t=>`<option value="${escape(t.key)}" ${t.key===selected?'selected':''}>${escape(t.name)}</option>`).join('')}`;
function withSidebar(html,active){
 if(state?.user.role!=='admin')return html;
 const link=(hash,key,label)=>`<a href="${hash}" class="side-link ${active===key?'active':''}"${active===key?' aria-current="page"':''}>${label}</a>`;
 return `<div class="admin-layout"><aside class="sidebar" aria-label="Admin navigation"><a class="side-brand brand-link" href="/" title="Back to weekly tasks">${logo()}<span>TaskBoard</span><small>Admin</small></a><nav>${link('#','tasks','Weekly tasks')}${link('#admin','admin','Team members')}${link('#posts','posts','Posts')}${link('#types','types','Types')}${link('#access','access','Access')}</nav><div class="side-section">Tools</div><button type="button" class="side-link" data-side="audit">Activity</button><button type="button" class="side-link" data-side="notifications">Slack notifications</button><div class="side-user"><strong>${escape(state.user.name)}</strong><small>${escape(state.user.email)}</small><button type="button" class="side-link" data-side="logout">Sign out</button></div></aside><div class="admin-main">${html}</div></div>`;
}
function bindSidebar(){
 app.querySelector('[data-side=audit]')?.addEventListener('click',audit);
 app.querySelector('[data-side=notifications]')?.addEventListener('click',notifications);
 app.querySelector('[data-side=logout]')?.addEventListener('click',async()=>{if(pendingSaves||drafts.size){notice('Save your changes before signing out.');return;}await api('logout',{});login();});
}
let peopleRequest=0;const peopleFilter={q:'',section:'',post:'',type:'',access:''};
async function peoplePage(){
 const request=++peopleRequest;
 app.innerHTML=withSidebar(`<main class="sheet admin-page"><header><h1>Team members</h1><span class="spacer"></span>${themeButton()}<button class="primary" id="admin-add-member">＋ Add member</button></header><p class="admin-note">Post and employment type are visible only to admins.</p><div id="people-summary" class="stat-row"></div><div class="toolbar admin-filters"><input class="search" id="people-q" type="search" placeholder="Search name or email" aria-label="Search people" value="${escape(peopleFilter.q)}"><select id="people-f-section" aria-label="Filter by section"><option value="">All sections</option>${state.sections.map(s=>`<option ${peopleFilter.section===s?'selected':''}>${escape(s)}</option>`).join('')}</select><select id="people-f-post" aria-label="Filter by post"><option value="">All posts</option><option value="none" ${peopleFilter.post==='none'?'selected':''}>Post not set</option>${state.designations.map(d=>`<option value="${d.id}" ${peopleFilter.post===String(d.id)?'selected':''}>${escape(d.name)}</option>`).join('')}</select><select id="people-f-type" aria-label="Filter by type"><option value="">All types</option>${(state.employmentTypes||[]).map(t=>`<option value="${escape(t.key)}" ${peopleFilter.type===t.key?'selected':''}>${escape(t.name)}</option>`).join('')}<option value="none" ${peopleFilter.type==='none'?'selected':''}>Type not set</option></select><select id="people-f-access" aria-label="Filter by access"><option value="">All access</option><option value="admin" ${peopleFilter.access==='admin'?'selected':''}>Admins</option><option value="viewer" ${peopleFilter.access==='viewer'?'selected':''}>Non-admins</option></select></div><div id="people-table" aria-live="polite">Loading…</div></main>`,'admin');
 bindSidebar();
 app.querySelector('#admin-add-member').onclick=()=>memberForm({},{withAccess:true});
 let data;
 try{data=await api('admin/people');}catch(e){if(request===peopleRequest)app.querySelector('#people-table').textContent=e.message;return;}
 if(request!==peopleRequest||location.hash!=='#admin'||!state)return;
 const people=data.people,count=f=>people.filter(f).length;
 // Stat cards come from the workspace's own types; clicking one filters the table by it.
 const summary=()=>{const cards=[['People',people.length,'',''],...(state.employmentTypes||[]).map(t=>[t.name,count(p=>p.employmentType===t.key),'type',t.key]),['Type not set',count(p=>!p.employmentType),'type','none'],['Admins',count(p=>p.access==='admin'),'access','admin']];
  app.querySelector('#people-summary').innerHTML=cards.map(([l,n,key,value])=>{const on=key?peopleFilter[key]===value:!peopleFilter.type&&!peopleFilter.access;return `<button type="button" class="stat ${on?'active':''}" data-stat-key="${key}" data-stat-value="${escape(value)}" aria-pressed="${on}" title="${key?`Show only ${escape(l)}`:'Clear type and access filters'}"><strong>${n}</strong><span>${escape(l)}</span></button>`;}).join('');
  app.querySelectorAll('[data-stat-key]').forEach(b=>b.onclick=()=>{const key=b.dataset.statKey,value=b.dataset.statValue;if(!key){peopleFilter.type='';peopleFilter.access='';}else peopleFilter[key]=peopleFilter[key]===value?'':value;app.querySelector('#people-f-type').value=peopleFilter.type;app.querySelector('#people-f-access').value=peopleFilter.access;draw();});};
 const draw=()=>{
  summary();
  const f=peopleFilter,q=f.q.trim().toLowerCase();
  const rows=people.filter(p=>(!q||`${p.name} ${p.email}`.toLowerCase().includes(q))&&(!f.section||p.sections.includes(f.section))&&(!f.post||(f.post==='none'?!p.designationId:String(p.designationId)===f.post))&&(!f.type||(f.type==='none'?!p.employmentType:p.employmentType===f.type))&&(!f.access||(f.access==='admin'?p.access==='admin':p.access!=='admin')));
  const accessCell=p=>{const why=!p.email?'Add an email to grant access':(!state.passwordLogin&&!p.email.toLowerCase().endsWith('@'+state.allowedDomain))?`Only @${state.allowedDomain} emails can be admins`:'';return `<select data-access="${p.id}" aria-label="Access for ${escape(p.name)}" ${why?`disabled title="${escape(why)}"`:''}><option value="viewer">Non-admin</option><option value="admin" ${p.access==='admin'?'selected':''}>Admin</option></select>${p.self?'<small>You</small>':''}`;};
  app.querySelector('#people-table').innerHTML=rows.length?`<div class="admin-table-wrap"><table class="admin-table" aria-label="Team members"><thead><tr><th>Person</th><th>Sections</th><th>Post</th><th>Type</th><th>Access</th><th><span class="visually-hidden">Actions</span></th></tr></thead><tbody>${rows.map(p=>`<tr data-person-row="${p.id}"><td><strong>${escape(p.name)}</strong><small>${escape(p.email||'No email')}</small></td><td>${p.sections.map(escape).join(', ')}</td><td><select data-post="${p.id}" aria-label="Post for ${escape(p.name)}">${postOptions(p.designationId)}</select></td><td><select data-type="${p.id}" aria-label="Type for ${escape(p.name)}">${typeOptions(p.employmentType)}</select></td><td>${accessCell(p)}</td><td><button data-edit-person="${p.id}">Edit</button></td></tr>`).join('')}</tbody></table></div><p class="admin-note">${rows.length} of ${people.length} people</p>`:'<div class="empty">No people match these filters.</div>';
  const saveProfile=id=>{const row=app.querySelector(`[data-person-row="${id}"]`);mutate('member-profile',{id,designationId:row.querySelector('[data-post]').value||null,employmentType:row.querySelector('[data-type]').value||null});};
  app.querySelectorAll('[data-post],[data-type]').forEach(select=>select.onchange=()=>saveProfile(Number(select.dataset.post||select.dataset.type)));
  app.querySelectorAll('[data-access]').forEach(select=>select.onchange=()=>{
   const p=people.find(p=>p.id===Number(select.dataset.access)),role=select.value;
   if(p.self&&role!=='admin'){select.value='admin';form('Remove your own admin access?',`<p>You will become a Non-admin and be signed out. Another admin will have to restore your access.</p>`,()=>mutate('member-access',{id:p.id,role}));modal.querySelector('button.primary').textContent='Remove my admin access';return;}
   mutate('member-access',{id:p.id,role});
  });
  app.querySelectorAll('[data-edit-person]').forEach(button=>button.onclick=()=>{const m=state.members.find(m=>m.id===Number(button.dataset.editPerson));if(m)memberForm(m);});
 };
 const bind=(id,key)=>{const el=app.querySelector(id);el.addEventListener(el.tagName==='INPUT'?'input':'change',()=>{peopleFilter[key]=el.value;draw();});};
 bind('#people-q','q');bind('#people-f-section','section');bind('#people-f-post','post');bind('#people-f-type','type');bind('#people-f-access','access');
 draw();
}
function typesPage(){
 const counts=new Map();for(const m of state.members)if(m.employmentType&&!m.copyOf)counts.set(m.employmentType,(counts.get(m.employmentType)||0)+1);
 const types=state.employmentTypes||[],people=n=>`${n} ${n===1?'person':'people'}`;
 app.innerHTML=withSidebar(`<main class="sheet admin-page"><header><h1>Types</h1><span class="spacer"></span>${themeButton()}</header><p class="admin-note">Employment types like Full-time or Intern are visible only to admins. Each type gets its own card on Team members. Removing a type sets affected people to “Not set”.</p><form id="add-type" class="post-add"><input name="name" maxlength="60" placeholder="New type, e.g. Part-time" aria-label="New type name" required><button class="primary">Add type</button></form><div class="post-list">${types.map(t=>`<div class="post-row"><div><strong>${escape(t.name)}</strong><small>${people(counts.get(t.key)||0)}</small></div><button data-rename-type="${escape(t.key)}">Rename</button><button data-remove-type="${escape(t.key)}">Remove</button></div>`).join('')||'<div class="empty">No types yet.</div>'}</div></main>`,'types');
 bindSidebar();
 app.querySelector('#add-type').onsubmit=async e=>{e.preventDefault();const name=e.target.name.value;e.target.querySelector('button').disabled=true;await mutate('employment-types',{op:'add',name});};
 app.querySelectorAll('[data-rename-type]').forEach(b=>b.onclick=()=>{const t=types.find(t=>t.key===b.dataset.renameType);form('Rename type',`<label>Name<input name="name" maxlength="60" required value="${escape(t.name)}"></label>`,v=>mutate('employment-types',{op:'rename',key:t.key,name:v.name}));});
 app.querySelectorAll('[data-remove-type]').forEach(b=>b.onclick=()=>{const t=types.find(t=>t.key===b.dataset.removeType),n=counts.get(t.key)||0;form(`Remove “${escape(t.name)}”?`,`<p>${n?`${people(n)} will have their type set to “Not set”.`:'No one currently has this type.'}</p>`,()=>mutate('employment-types',{op:'remove',key:t.key}));modal.querySelector('button.primary').textContent='Remove type';});
}
function postsPage(){
 const counts=new Map();for(const m of state.members)if(m.designationId&&!m.copyOf)counts.set(m.designationId,(counts.get(m.designationId)||0)+1);
 app.innerHTML=withSidebar(`<main class="sheet admin-page"><header><h1>Posts</h1><span class="spacer"></span>${themeButton()}</header><p class="admin-note">Posts like QA Lead or MTS 1 are visible only to admins. Removing a post sets affected people to “Not set”.</p><form id="add-post" class="post-add"><input name="name" maxlength="60" placeholder="New post, e.g. MTS 3" aria-label="New post name" required><button class="primary">Add post</button></form><div class="post-list">${state.designations.map(d=>`<div class="post-row"><div><strong>${escape(d.name)}</strong><small>${counts.get(d.id)||0} ${(counts.get(d.id)||0)===1?'person':'people'}</small></div><button data-rename-post="${d.id}">Rename</button><button data-remove-post="${d.id}">Remove</button></div>`).join('')||'<div class="empty">No posts yet.</div>'}</div></main>`,'posts');
 bindSidebar();
 app.querySelector('#add-post').onsubmit=async e=>{e.preventDefault();const name=e.target.name.value;e.target.querySelector('button').disabled=true;await mutate('designations',{op:'add',name});};
 app.querySelectorAll('[data-rename-post]').forEach(b=>b.onclick=()=>{const d=state.designations.find(d=>d.id===Number(b.dataset.renamePost));form('Rename post',`<label>Name<input name="name" maxlength="60" required value="${escape(d.name)}"></label>`,v=>mutate('designations',{op:'rename',id:d.id,name:v.name}));});
 app.querySelectorAll('[data-remove-post]').forEach(b=>b.onclick=()=>{const d=state.designations.find(d=>d.id===Number(b.dataset.removePost)),n=counts.get(d.id)||0;form(`Remove “${escape(d.name)}”?`,`<p>${n?`${n} ${n===1?'person':'people'} will have their post set to “Not set”.`:'No one currently has this post.'}</p>`,()=>mutate('designations',{op:'remove',id:d.id}));modal.querySelector('button.primary').textContent='Remove post';});
}

function localToday(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
// Category tab order: admins reorder for everyone; others keep a personal order in this browser.
const tabOrderKey=()=>`taskboard-tab-order-${state.user.id}`;
function tabSections(){
 if(state.user.role==='admin')return state.sections;
 let saved=[];try{saved=JSON.parse(localStorage.getItem(tabOrderKey())||'[]');}catch{}
 const known=Array.isArray(saved)?saved.filter(s=>state.sections.includes(s)):[];
 return [...known,...state.sections.filter(s=>!known.includes(s))];
}
function saveTabOrder(order){
 if(order.join('\n')===tabSections().join('\n'))return;
 if(state.user.role==='admin'){state.sections=order;render();mutate('category-order',{sections:order});}
 else{try{localStorage.setItem(tabOrderKey(),JSON.stringify(order));}catch{}render();}
}
function bindTabDrag(nav){
 const tabs=()=>[...nav.querySelectorAll('[data-section]')].filter(t=>t.dataset.section!=='All teams');
 const clear=()=>tabs().forEach(t=>t.classList.remove('drop-before','drop-after','tab-dragging'));
 for(const tab of tabs()){
  // Keyboard: Alt+Shift+Left/Right moves the focused tab.
  tab.addEventListener('keydown',e=>{if(!e.altKey||!e.shiftKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const order=tabSections(),i=order.indexOf(tab.dataset.section),j=i+(e.key==='ArrowLeft'?-1:1);if(j<0||j>=order.length)return;[order[i],order[j]]=[order[j],order[i]];const name=tab.dataset.section;saveTabOrder(order);app.querySelector(`.tabs [data-section="${CSS.escape(name)}"]`)?.focus();});
  tab.addEventListener('pointerdown',down=>{
   if(down.button!==0||down.pointerType==='touch')return;
   let dragging=false,target=null,after=false;
   const move=e=>{
    if(!dragging){if(Math.abs(e.clientX-down.clientX)<6)return;dragging=true;tab.classList.add('tab-dragging');document.body.classList.add('dragging-tab');}
    clear();tab.classList.add('tab-dragging');
    const others=tabs().filter(t=>t!==tab);target=others.find(t=>{const r=t.getBoundingClientRect();return e.clientX<r.right;})||others.at(-1);
    if(!target)return;const r=target.getBoundingClientRect();after=e.clientX>r.left+r.width/2;target.classList.add(after?'drop-after':'drop-before');
   };
   const end=e=>{
    document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',end);document.removeEventListener('keydown',esc,true);
    document.body.classList.remove('dragging-tab');clear();
    if(!dragging)return;
    // Swallow the click that follows a drag so it doesn't also switch tabs.
    tab.addEventListener('click',c=>{c.stopImmediatePropagation();c.preventDefault();},{capture:true,once:true});
    if(e.type!=='pointerup'||!target)return;
    const order=tabSections().filter(s=>s!==tab.dataset.section);order.splice(order.indexOf(target.dataset.section)+(after?1:0),0,tab.dataset.section);saveTabOrder(order);
   };
   const esc=e=>{if(e.key==='Escape'){dragging&&end({type:'cancel'});}};
   document.addEventListener('pointermove',move);document.addEventListener('pointerup',end);document.addEventListener('keydown',esc,true);
  });
 }
}
// Right-click (or the keyboard menu key / Shift+F10) on a category tab opens its menu.
function tabMenu(e,tab,name){
 closeTabMenu();
 const menu=document.createElement('div');menu.className='context-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label',`${name} options`);
 const pinned=state.pinnedSections?.includes(name),editors=state.categoryEditors?.[name]?.length||0;
 menu.innerHTML=`<button type="button" role="menuitem" data-menu="rename">Rename</button><button type="button" role="menuitem" data-menu="pin">${pinned?'Unpin':'Pin'}</button><button type="button" role="menuitem" data-menu="access">Give edit access${editors?` (${editors})`:''}</button>${state.sections.length>1?'<hr><button type="button" role="menuitem" class="danger" data-menu="delete">Delete category</button>':''}`;
 document.body.append(menu);
 // Keyboard-opened menus report 0,0; place those under the tab instead.
 const r=tab.getBoundingClientRect(),x=e.clientX||r.left,y=e.clientY||r.bottom+4;
 menu.style.left=Math.min(x,innerWidth-menu.offsetWidth-8)+'px';menu.style.top=Math.min(y,innerHeight-menu.offsetHeight-8)+'px';
 const items=[...menu.querySelectorAll('[role=menuitem]')];items[0].focus();
 const actions={rename:()=>renameCategory(name),pin:()=>mutate('categories/pin',{name,pinned:!pinned}),access:()=>categoryAccess(name),delete:()=>deleteCategory(name)};
 items.forEach(b=>b.onclick=()=>{closeTabMenu();actions[b.dataset.menu]();});
 menu.addEventListener('keydown',ev=>{if(!['ArrowDown','ArrowUp'].includes(ev.key))return;ev.preventDefault();const i=items.indexOf(document.activeElement);items[(i+(ev.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();});
 const away=ev=>{if(!menu.contains(ev.target))closeTabMenu();},key=ev=>{if(ev.key==='Escape'){closeTabMenu();tab.focus();}};
 setTimeout(()=>{document.addEventListener('pointerdown',away,true);document.addEventListener('keydown',key,true);addEventListener('scroll',closeTabMenu,true);addEventListener('resize',closeTabMenu);addEventListener('hashchange',closeTabMenu);});
 closeTabMenu.cleanup=()=>{document.removeEventListener('pointerdown',away,true);document.removeEventListener('keydown',key,true);removeEventListener('scroll',closeTabMenu,true);removeEventListener('resize',closeTabMenu);removeEventListener('hashchange',closeTabMenu);};
}
function renameCategory(name){
 form('Rename category',`<label>Name<input name="newName" maxlength="60" required value="${escape(name)}"></label>`,async v=>{const ok=await mutate('categories/rename',{name,newName:v.newName});if(ok&&section===name)section=v.newName.normalize('NFKC').trim().replace(/\s+/g,' ');if(ok)render();return ok;});
}
// Pick which people can edit this one category. Admins can already edit everything.
function categoryAccess(name){
 const chosen=new Set(state.categoryEditors?.[name]||[]),byEmail=new Map();
 for(const m of state.members)if(m.email&&!byEmail.has(m.email.toLowerCase()))byEmail.set(m.email.toLowerCase(),m);
 const people=[...byEmail.entries()].sort((a,b)=>a[1].name.localeCompare(b[1].name));
 for(const email of chosen)if(!byEmail.has(email))people.push([email,{name:email,section:''}]);
 let search='';
 modal.innerHTML=`<h2>Edit access · ${escape(name)}</h2><form id="access-form"><p>People selected here can edit tasks for everyone in <strong>${escape(name)}</strong> only. Admins can already edit every category.</p><label>Search people<input id="access-search" type="search" placeholder="Name or email" autocomplete="off"></label><div class="people-select-toolbar"><span id="access-count" role="status"></span><button id="access-clear" type="button">Clear</button></div><div id="access-results" class="people-results"></div><div class="actions"><button type="button" id="access-cancel">Cancel</button><button class="primary">Save access</button></div><p class="error" role="alert"></p></form>`;
 modal.showModal();
 const list=modal.querySelector('#access-results'),countEl=modal.querySelector('#access-count');
 const draw=()=>{const q=search.trim().toLowerCase(),rows=people.filter(([email,m])=>!q||`${m.name} ${email}`.toLowerCase().includes(q));
  list.innerHTML=rows.map(([email,m])=>`<label class="people-option"><input type="checkbox" value="${escape(email)}" ${chosen.has(email)?'checked':''}><span><strong>${escape(m.name)}</strong><small>${escape(email)}${m.section?` · ${escape(m.section)}`:''}</small></span></label>`).join('')||'<div class="empty">No people with an email match.</div>';
  countEl.textContent=`${chosen.size} with edit access`;
  list.querySelectorAll('input').forEach(i=>i.onchange=()=>{i.checked?chosen.add(i.value):chosen.delete(i.value);countEl.textContent=`${chosen.size} with edit access`;});};
 modal.querySelector('#access-search').oninput=e=>{search=e.target.value;draw();};
 modal.querySelector('#access-clear').onclick=()=>{chosen.clear();draw();};
 modal.querySelector('#access-cancel').onclick=()=>modal.close();
 modal.querySelector('#access-form').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button.primary');b.disabled=true;try{if(await mutate('categories/editors',{name,emails:[...chosen]}))modal.close();}finally{b.disabled=false;}};
 draw();modal.querySelector('#access-search').focus();
}
function closeTabMenu(){document.querySelector('.context-menu')?.remove();closeTabMenu.cleanup?.();closeTabMenu.cleanup=null;}
function deleteCategory(name){
 const teamIds=state.teams.filter(t=>t.section===name).map(t=>t.id),inside=state.members.filter(m=>teamIds.includes(m.teamId));
 const roots=new Map(state.members.map(m=>[m.id,m.copyOf??m.id]));
 const elsewhere=inside.filter(m=>state.members.some(o=>o.id!==m.id&&roots.get(o.id)===roots.get(m.id)&&!teamIds.includes(o.teamId))).length,moving=inside.length-elsewhere;
 const targets=state.teams.filter(t=>t.section!==name);
 form(`Delete “${escape(name)}”?`,inside.length?`${moving?`<label>Move ${moving} ${moving===1?'person':'people'} to<select name="moveTo">${targets.map(t=>`<option value="${t.id}">${escape(t.section===t.name?t.section:t.name)}</option>`).join('')}</select></label><p>Their tasks and priorities move with them.</p>`:`<input type="hidden" name="moveTo" value="${targets[0]?.id}">`}${elsewhere?`<p>${elsewhere} ${elsewhere===1?'person is':'people are'} also in another category and will stay there; this category’s copy and its tasks are removed.</p>`:''}`:'<p>This category is empty.</p>',async v=>{
  if(!await mutate('categories/delete',{name,moveTo:Number(v.moveTo)}))return false;
  section='All teams';render();return true;
 });
 modal.querySelector('button.primary').textContent='Delete category';
}
