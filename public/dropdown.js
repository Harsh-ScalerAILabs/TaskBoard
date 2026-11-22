// Keep the original select as the form value and change-event source.
// The visible control and its popover are entirely app styled.
import {recentlyClosed,trackClose} from './datepicker.js';
let sequence=0;
const controls=new WeakMap();
function enhance(select){
 if(controls.has(select))return;
 const trigger=document.createElement('button'),list=document.createElement('div');
 const id=`dropdown-${++sequence}`;
 trigger.type='button';trigger.className='dropdown-trigger';
 trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');
 trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls',id);
 const label=select.closest('label');
 trigger.setAttribute('aria-label',select.getAttribute('aria-label')||[...(label?.childNodes||[])].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join(' ')||'Choose an option');
 list.id=id;list.className='dropdown-list';list.setAttribute('role','listbox');list.setAttribute('popover','auto');
 list.setAttribute('aria-label',trigger.getAttribute('aria-label'));
 select.hidden=true;select.tabIndex=-1;select.after(trigger);
 // Place the popup outside the label, but inside its dialog/top-layer context.
 (select.closest('dialog')||document.body).append(list);trackClose(list);
 let active=-1,query='',typedAt=0;
 const isOpen=()=>list.matches(':popover-open');
 const options=()=>[...select.options];
 const enabled=()=>options().map((o,i)=>!o.disabled&&!o.parentElement.disabled?i:-1).filter(i=>i>=0);
 function sync(){
  const text=select.selectedOptions[0]?.textContent||'Choose an option';
  if(trigger.textContent!==text)trigger.textContent=text;
  if(trigger.disabled!==select.disabled)trigger.disabled=select.disabled;
  if(trigger.disabled&&isOpen())close();
 }
 function highlight(index){
  active=index;
  [...list.children].forEach((node,i)=>node.classList.toggle('active',i===active));
  if(active>=0){trigger.setAttribute('aria-activedescendant',`${id}-${active}`);list.children[active]?.scrollIntoView({block:'nearest'});}
 }
 function close(){if(isOpen())list.hidePopover();trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-activedescendant');}
 const parentMenu=select.closest('details');
 parentMenu?.addEventListener('toggle',()=>{if(!parentMenu.open)close();});
 function open(){
  if(trigger.disabled||isOpen())return;
  list.replaceChildren(...options().map((option,i)=>{
   const item=document.createElement('div');item.id=`${id}-${i}`;item.className='dropdown-option';
   item.setAttribute('role','option');item.setAttribute('aria-selected',String(option.selected));
   item.setAttribute('aria-disabled',String(!enabled().includes(i)));item.textContent=option.textContent;
   item.onpointerdown=e=>e.preventDefault();
   item.onclick=()=>choose(i);return item;
  }));
  const rect=trigger.getBoundingClientRect(),below=innerHeight-rect.bottom-12,above=rect.top-12;
  const height=Math.min(280,Math.max(below,above));
  list.style.width=`${Math.min(rect.width,innerWidth-16)}px`;
  list.style.left=`${Math.max(8,Math.min(rect.left,innerWidth-rect.width-8))}px`;
  list.style.maxHeight=`${height}px`;list.style.top='auto';list.style.bottom='auto';
  if(below>=Math.min(280,options().length*36+10))list.style.top=`${rect.bottom+5}px`;
  else if(above>below)list.style.bottom=`${innerHeight-rect.top+5}px`;
  else list.style.top=`${rect.bottom+5}px`;
  list.showPopover();trigger.setAttribute('aria-expanded','true');
  highlight(enabled().includes(select.selectedIndex)?select.selectedIndex:(enabled()[0]??-1));
 }
 function choose(index){
  if(!enabled().includes(index))return;
  const changed=select.selectedIndex!==index;
  select.selectedIndex=index;sync();close();trigger.focus();
  if(changed){select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));}
 }
 // Clicking the trigger again closes the list (light dismiss already closed it on pointerdown).
 trigger.onclick=()=>{if(isOpen())close();else if(!recentlyClosed(list))open();};
 trigger.onkeydown=e=>{
  if(e.key==='Escape'&&isOpen()){e.preventDefault();e.stopPropagation();close();return;}
  if(e.key==='Tab'){close();return;}
  if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
   e.preventDefault();const wasOpen=isOpen();open();const items=enabled();
   if(!items.length)return;
   if(e.key==='Home')highlight(items[0]);
   else if(e.key==='End')highlight(items.at(-1));
   else if(wasOpen)highlight(items[Math.max(0,Math.min(items.length-1,items.indexOf(active)+(e.key==='ArrowDown'?1:-1)))]);
  }else if(e.key==='Enter'||e.key===' '){e.preventDefault();if(isOpen())choose(active);else open();}
  else if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   e.preventDefault();open();query=Date.now()-typedAt>700?e.key:query+e.key;typedAt=Date.now();
   const match=enabled().find(i=>options()[i].textContent.trim().toLowerCase().startsWith(query.toLowerCase()));
   if(match!==undefined)highlight(match);
  }
 };
 list.addEventListener('toggle',()=>{if(!isOpen()){trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-activedescendant');}});
 select.addEventListener('change',sync);
 select.form?.addEventListener('reset',()=>queueMicrotask(sync));
 controls.set(select,{sync,close,list});sync();
}
const tracked=new Set();
function scan(){
 for(const select of tracked){if(!select.isConnected){controls.get(select).list.remove();tracked.delete(select);}else controls.get(select).sync();}
 document.querySelectorAll('select').forEach(select=>{enhance(select);tracked.add(select);});
}
new MutationObserver(scan).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','selected']});
const closeAll=()=>{for(const select of tracked)controls.get(select).close();};
window.addEventListener('resize',closeAll);
document.addEventListener('scroll',e=>{if(!e.target.closest?.('.dropdown-list'))closeAll();},true);
document.addEventListener('close',closeAll,true);
scan();
