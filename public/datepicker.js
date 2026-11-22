// App-styled calendar popover. Used for the week picker and in place of every native date input.
// Clicking the trigger while the calendar is open closes it.
import {calendarDays,weekOf} from './grid.js';

const pad=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date();return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;};
const addDays=(day,n)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const shiftMonth=(month,n)=>{const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7);};
const monthLabel=month=>new Date(month+'-01T12:00:00Z').toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
const dayLabel=day=>new Date(day+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
export const formatDate=day=>new Date(day+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const CHEVRON='<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// A click on a trigger arrives after light dismiss has already closed its popover, so treat a
// click that lands right after a close as "close", not "open again".
export function recentlyClosed(popover){return performance.now()-(Number(popover.dataset.closedAt)||0)<350;}
export function trackClose(popover){popover.addEventListener('beforetoggle',e=>{if(e.newState==='closed')popover.dataset.closedAt=String(performance.now());});}

const open=new Set();
export function createPicker({mode='day',container=document.body}={}){
 const pop=document.createElement('div');
 pop.className='datepicker';pop.setAttribute('popover','auto');pop.setAttribute('role','dialog');
 pop.setAttribute('aria-label',mode==='week'?'Choose a week':'Choose a date');
 container.append(pop);trackClose(pop);
 let month='',value='',focusDay='',trigger=null,onPick=()=>{},clearable=false;
 const isOpen=()=>pop.matches(':popover-open');
 const selected=day=>Boolean(value)&&(mode==='week'?weekOf(day)===value:day===value);
 function render(focus=false){
  const days=calendarDays(month),now=today();
  pop.innerHTML=`<div class="dp-head"><button type="button" class="dp-nav" data-month="-1" aria-label="Previous month">${CHEVRON}</button><strong aria-live="polite">${monthLabel(month)}</strong><button type="button" class="dp-nav dp-next" data-month="1" aria-label="Next month">${CHEVRON}</button></div><div class="dp-grid" role="grid">${['Mo','Tu','We','Th','Fr','Sa','Su'].map(d=>`<span class="dp-dow">${d}</span>`).join('')}${days.map((day,i)=>{const sel=selected(day),col=i%7;const cls=['dp-day',day.slice(0,7)!==month&&'dp-out',day===now&&'dp-today',sel&&'dp-selected',sel&&mode==='week'&&'dp-in-week',sel&&mode==='week'&&col===0&&'dp-week-start',sel&&mode==='week'&&col===6&&'dp-week-end'].filter(Boolean).join(' ');return `<button type="button" class="${cls}" data-day="${day}" tabindex="${day===focusDay?0:-1}" aria-label="${dayLabel(day)}" aria-pressed="${sel}">${Number(day.slice(-2))}</button>`;}).join('')}</div><div class="dp-foot"><button type="button" class="dp-link" data-today>${mode==='week'?'This week':'Today'}</button>${clearable?'<button type="button" class="dp-link" data-clear>Clear</button>':''}</div>`;
  if(focus)pop.querySelector(`[data-day="${focusDay}"]`)?.focus();
 }
 function moveFocus(day){focusDay=day;if(day.slice(0,7)!==month){month=day.slice(0,7);render(true);}else{pop.querySelectorAll('.dp-day').forEach(b=>b.tabIndex=b.dataset.day===day?0:-1);pop.querySelector(`[data-day="${day}"]`)?.focus();}}
 function pick(day){onPick(day);close();trigger?.focus();}
 pop.addEventListener('click',e=>{
  const nav=e.target.closest('[data-month]'),day=e.target.closest('[data-day]');
  if(nav){month=shiftMonth(month,Number(nav.dataset.month));focusDay=`${month}-01`;render();}
  else if(day)pick(day.dataset.day);
  else if(e.target.closest('[data-today]'))pick(today());
  else if(e.target.closest('[data-clear]'))pick('');
 });
 pop.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();trigger?.focus();return;}
  if(!e.target.closest('[data-day]'))return;
  const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
  if(step){e.preventDefault();moveFocus(addDays(focusDay,step));}
  else if(e.key==='PageUp'||e.key==='PageDown'){e.preventDefault();const m=shiftMonth(focusDay.slice(0,7),e.key==='PageUp'?-1:1);moveFocus(`${m}-${pad(Math.min(Number(focusDay.slice(-2)),28))}`);}
  else if(e.key==='Home'||e.key==='End'){e.preventDefault();const mon=weekOf(focusDay);moveFocus(e.key==='Home'?mon:addDays(mon,6));}
 });
 function place(){
  const r=trigger.getBoundingClientRect(),w=pop.offsetWidth,h=pop.offsetHeight;
  const left=Math.max(8,Math.min(r.left+(mode==='week'?(r.width-w)/2:0),innerWidth-w-8));
  const below=innerHeight-r.bottom-8,top=below>=h+6||below>=r.top?r.bottom+6:r.top-h-6;
  pop.style.left=`${left}px`;pop.style.top=`${Math.max(8,top)}px`;
 }
 function show(from,options){
  trigger=from;value=options.value||'';onPick=options.onPick;clearable=Boolean(options.clearable);
  focusDay=value||today();month=focusDay.slice(0,7);render();
  pop.showPopover();place();open.add(pop);trigger.setAttribute('aria-expanded','true');
  requestAnimationFrame(()=>pop.querySelector(`[data-day="${focusDay}"]`)?.focus({preventScroll:true}));
 }
 function close(){if(isOpen())pop.hidePopover();}
 pop.addEventListener('toggle',e=>{if(e.newState==='closed'){open.delete(pop);trigger?.setAttribute('aria-expanded','false');}});
 return {
  pop,close,
  toggle(from,options){if(isOpen()&&trigger===from){close();return;}if(trigger===from&&recentlyClosed(pop))return;show(from,options);},
  remove(){close();pop.remove();}
 };
}

// Replace native date inputs with an app-styled trigger. The input stays as the form value.
const enhanced=new Map();
function enhance(input){
 const trigger=document.createElement('button');
 trigger.type='button';trigger.className='date-trigger';trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-expanded','false');
 const label=input.closest('label');
 const name=input.getAttribute('aria-label')||[...(label?.childNodes||[])].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join(' ')||'Date';
 const picker=createPicker({container:input.closest('dialog')||document.body});
 const sync=()=>{trigger.innerHTML=`<span class="${input.value?'':'date-placeholder'}">${input.value?formatDate(input.value):'Pick a date'}</span><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`;trigger.setAttribute('aria-label',`${name}: ${input.value?formatDate(input.value):'not set'}`);trigger.disabled=input.disabled;};
 trigger.addEventListener('click',()=>picker.toggle(trigger,{value:input.value,clearable:!input.required,onPick:day=>{if(day===input.value)return;input.value=day;sync();input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));}}));
 input.hidden=true;input.tabIndex=-1;input.after(trigger);
 input.form?.addEventListener('reset',()=>queueMicrotask(sync));
 enhanced.set(input,{picker,sync});sync();
}
function scan(){
 for(const [input,{picker}] of enhanced)if(!input.isConnected){picker.remove();enhanced.delete(input);}
 document.querySelectorAll('input[type=date]').forEach(input=>{if(!enhanced.has(input))enhance(input);});
}
new MutationObserver(scan).observe(document.body,{childList:true,subtree:true});
const closeAll=()=>{for(const pop of open)pop.hidePopover();};
addEventListener('resize',closeAll);
document.addEventListener('scroll',e=>{if(!e.target.closest?.('.datepicker'))closeAll();},true);
document.addEventListener('close',closeAll,true);
scan();
