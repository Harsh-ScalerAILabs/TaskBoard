const KEY='weekly-tracker-grid-size';
export function boundedSize(value,min,max,fallback){return Number.isFinite(value)?Math.max(min,Math.min(max,Math.round(value))):fallback;}
export function readSizes(storage,key=KEY){
 try{
  const raw=JSON.parse(storage.getItem(key)||'{}');
  return {columns:Array.from({length:8},(_,i)=>boundedSize(raw.columns?.[i],i?100:150,800,i?260:220)),rows:Object.fromEntries(Object.entries(raw.rows||{}).filter(([id])=>/^\d+$/.test(id)).map(([id,h])=>[id,boundedSize(h,32,400,40)]))};
 }catch{return {columns:[220,...Array(7).fill(260)],rows:{}};}
}
export function attachResize(wrapper,userId){
 const suffix=userId===undefined?'':`-${userId}`,key=KEY+suffix;
 const detachHeight=attachHeightResize(wrapper,suffix);
 let storage;try{storage=localStorage;}catch{}
 const sizes=readSizes(storage,key),table=wrapper.querySelector('table'),cols=[...table.querySelectorAll('col')];
 const rowElements=new Map([...table.querySelectorAll('tbody tr[data-member]')].map(row=>[row.dataset.member,row]));
 let active=null;
 const save=()=>{try{storage?.setItem(key,JSON.stringify(sizes));}catch{}};
 function paintColumn(index){
  cols[index].style.width=`${sizes.columns[index]}px`;
  if(index===0)wrapper.style.setProperty('--name-width',`${sizes.columns[0]}px`);
  table.style.width=`${sizes.columns.reduce((a,b)=>a+b,0)}px`;
  wrapper.querySelector(`[data-column-resize="${index}"]`)?.setAttribute('aria-valuenow',sizes.columns[index]);
 }
 function paintRow(id){
  const height=sizes.rows[id]||40,row=rowElements.get(id);if(!row)return;
  row.style.height=`${height}px`;row.style.setProperty('--row-height',`${height}px`);
  row.querySelectorAll('[data-row-resize]').forEach(h=>h.setAttribute('aria-valuenow',height));
 }
 sizes.columns.forEach((_,i)=>paintColumn(i));for(const id of rowElements.keys())paintRow(id);
 function finish(cancel=false){
  if(!active)return;const a=active;active=null;
  if(cancel){if(a.column){sizes.columns[a.id]=a.start;paintColumn(a.id);}else{sizes.rows[a.id]=a.start;paintRow(a.id);}}
  if(a.handle.hasPointerCapture?.(a.pointerId))a.handle.releasePointerCapture(a.pointerId);
  document.body.classList.remove('resizing-column','resizing-row');save();
 }
 const handles=wrapper.querySelectorAll('[data-column-resize],[data-row-resize]');
 handles.forEach(handle=>{
  const column=handle.hasAttribute('data-column-resize'),id=column?Number(handle.dataset.columnResize):handle.dataset.rowResize;
  handle.onpointerdown=e=>{
   if(e.button!==0)return;e.preventDefault();e.stopPropagation();
   finish();active={column,id,start:column?sizes.columns[id]:(sizes.rows[id]||40),coordinate:column?e.clientX:e.clientY,handle,pointerId:e.pointerId};
   handle.setPointerCapture(e.pointerId);document.body.classList.add(column?'resizing-column':'resizing-row');
  };
  handle.onpointermove=e=>{
   if(!active||active.handle!==handle)return;e.preventDefault();e.stopPropagation();
   const value=boundedSize(active.start+(column?e.clientX:e.clientY)-active.coordinate,column?(id?100:150):32,column?800:400,active.start);
   if(column){sizes.columns[id]=value;paintColumn(id);}else{sizes.rows[id]=value;paintRow(id);}
  };
  handle.onpointerup=e=>{if(active?.handle!==handle)return;e.stopPropagation();finish();};
  handle.onpointercancel=()=>finish(true);
  handle.onlostpointercapture=()=>finish();
  handle.ondblclick=e=>{e.preventDefault();e.stopPropagation();if(column){sizes.columns[id]=id?260:220;paintColumn(id);}else{delete sizes.rows[id];paintRow(id);}save();};
  handle.onkeydown=e=>{
   if(e.key==='Escape'){finish(true);return;}
   const direction=column?(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0):(e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0);
   if(!direction)return;e.preventDefault();e.stopPropagation();
   const current=column?sizes.columns[id]:(sizes.rows[id]||40),next=boundedSize(current+direction*(e.shiftKey?20:4),column?(id?100:150):32,column?800:400,current);
   if(column){sizes.columns[id]=next;paintColumn(id);}else{sizes.rows[id]=next;paintRow(id);}save();
  };
 });
 const cancel=e=>{if(e.key==='Escape')finish(true);};const blur=()=>finish();
 document.addEventListener('keydown',cancel);window.addEventListener('blur',blur);
 return ()=>{finish();detachHeight();document.removeEventListener('keydown',cancel);window.removeEventListener('blur',blur);};
}

function attachHeightResize(wrapper,suffix=''){
 const key='weekly-tracker-table-height'+suffix,min=120,max=2000;
 const handle=document.createElement('div');
 handle.className='table-height-resize';handle.tabIndex=0;
 handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','horizontal');
 handle.setAttribute('aria-label','Resize table height');handle.title='Drag to resize table height · Double-click to reset';
 handle.setAttribute('aria-valuemin',min);handle.setAttribute('aria-valuemax',max);
 wrapper.after(handle);
 let active=null;
 let requested=null;
 // The saved height is a maximum: categories with few people shrink to their rows instead of leaving empty space.
 function paint(height){requested=boundedSize(height,min,max,min);wrapper.style.height='';wrapper.style.maxHeight=`${requested}px`;sync();}
 function sync(){handle.setAttribute('aria-valuenow',Math.round(wrapper.getBoundingClientRect().height));}
 function save(){if(requested===null)return;try{localStorage.setItem(key,String(requested));}catch{}}
 try{const saved=Number(localStorage.getItem(key));if(saved>=min&&saved<=max)paint(saved);}catch{}
 sync();
 function finish(cancel=false){
  if(!active)return;const previous=active;active=null;
  if(cancel){wrapper.style.height=previous.height;wrapper.style.maxHeight=previous.maxHeight;requested=previous.requested;sync();}else save();
  if(handle.hasPointerCapture(previous.pointerId))handle.releasePointerCapture(previous.pointerId);
  document.body.classList.remove('resizing-row');
 }
 handle.onpointerdown=e=>{
  if(e.button!==0)return;e.preventDefault();handle.focus();
  active={pointerId:e.pointerId,y:e.clientY,start:wrapper.getBoundingClientRect().height,height:wrapper.style.height,maxHeight:wrapper.style.maxHeight,requested};
  handle.setPointerCapture(e.pointerId);document.body.classList.add('resizing-row');
 };
 handle.onpointermove=e=>{if(active){e.preventDefault();paint(active.start+e.clientY-active.y);}};
 handle.onpointerup=()=>finish();handle.onpointercancel=()=>finish(true);handle.onlostpointercapture=()=>finish();
 handle.ondblclick=()=>{requested=null;wrapper.style.height='';wrapper.style.maxHeight='';try{localStorage.removeItem(key);}catch{}sync();};
 handle.onkeydown=e=>{
  const direction=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0;
  if(!direction)return;e.preventDefault();paint(wrapper.getBoundingClientRect().height+direction*(e.shiftKey?50:10));save();
 };
 const cancel=e=>{if(e.key==='Escape')finish(true);},blur=()=>finish();
 document.addEventListener('keydown',cancel);window.addEventListener('blur',blur);
 return ()=>{finish();handle.remove();document.removeEventListener('keydown',cancel);window.removeEventListener('blur',blur);};
}
