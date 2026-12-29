'use strict';
const host=acquireVsCodeApi(),el=id=>document.getElementById(id);
const box=el('historyBox'),filter=el('filter'),list=el('records'),pane=el('detail');
let keys={},items=[],visible=[],index=0,detail,focusEpoch=0;
for(const event of ['keydown','pointerdown','input'])window.addEventListener(event,()=>focusEpoch++,true);
const send=(type,data={})=>host.postMessage({type,...data,session:document.documentElement.dataset.session});
const root=document.documentElement;
const measure=new IntersectionObserver(([entry])=>{
  const {x,width}=entry.intersectionRect;
  if(!width)return;
  root.style.setProperty('--x',x+'px');
  root.style.setProperty('--width',Math.max(100,width-Math.min(140,width*.18))+'px');
});
measure.observe(root);
window.addEventListener('resize',()=>{measure.disconnect();measure.observe(root)});
function focus(){box.focus({preventScroll:true})}
function state(){
  return {query:filter.value,search:document.activeElement===filter,caret:filter.selectionStart,scroll:list.scrollTop};
}
function preview(id){
  send('preview',{id,view:state()});
}
function select(next,notify=true){
  index=Math.max(0,Math.min(next,visible.length-1));
  const row=list.children[index];
  list.querySelector('[aria-selected=true]')?.setAttribute('aria-selected','false');
  if(!row||!visible.length){
    if(notify)preview(null);
    return;
  }
  row.setAttribute('aria-selected','true');
  const r=row.getBoundingClientRect(),p=list.getBoundingClientRect();
  if(r.top<p.top)list.scrollTop+=r.top-p.top-4;
  if(r.bottom>p.bottom)list.scrollTop+=r.bottom-p.bottom+4;
  if(notify)preview(visible[index].id);
}
function openItem(i){
  if(visible[i])send('open',{id:visible[i].id,view:state()});
}
function draw(selected,scroll=0,initial=false){
  const q=filter.value.trim().toLowerCase();
  visible=items.filter(x=>!q||[x.question,x.answer,x.span,x.meta].some(t=>t.toLowerCase().includes(q)));
  list.replaceChildren();
  el('count').textContent=visible.length+viText(" saved");
  if(!visible.length){
    const blank=document.createElement('div');blank.className='empty';
    blank.textContent=items.length?viText("No matching answers"):viText("No history yet. Ask about code with Ctrl+Shift+A to get started.");
    list.append(blank);
  }
  visible.forEach((x,i)=>{
    const b=document.createElement('button');
    b.setAttribute('role','option');b.tabIndex=-1;
    const title=document.createElement('span'),meta=document.createElement('span');
    const span=document.createElement('b');
    span.className='span'+(x.line?'':' old');span.textContent=x.span;
    title.append(span,'  '+x.question);
    meta.className='meta';meta.textContent=x.meta;
    b.append(title,meta);b.onclick=()=>openItem(i);list.append(b);
  });
  list.scrollTop=scroll;
  const found=visible.findIndex(x=>x.id===selected);
  select(found,found<0&&(!initial||!!selected||!!visible.length));
}
window.addEventListener('message',({data:m})=>{
  items=m.items;detail=m.detail;keys=m.keys;
  el('back').title=viText("Back (")+(keys.back||'Backspace')+')';
  el('follow').textContent=keys.follow?viText("Follow up (")+keys.follow+')':viText("Follow up");
  const nav=(keys.next||'↓')+'/'+(keys.previous||'↑');
  el('name').textContent=m.name+(detail?viText(" · Code Q&A"):viText(" · Answer history"));
  el('back').hidden=pane.hidden=!detail;
  el('remove').hidden=!detail?.id;
  el('follow').hidden=!detail?.line;list.hidden=!!detail;
  if(detail){
    filter.hidden=true;pane.scrollTop=0;
    el('where').textContent=(detail.line?viText("Current "):'')+detail.span+' · '+detail.meta;
    el('where').classList.toggle('old',!detail.line);
    el('question').textContent=detail.question;
    el('answer').innerHTML=detail.html;
    el('keys').textContent=nav+viText(" scroll · ")+(keys.back||'Backspace')+viText(" list · Esc to return to code");
  }else{
    filter.value=m.view.query||'';filter.hidden=!m.view.search&&!filter.value;
    el('keys').textContent=nav+viText(" preview · ")+(keys.find?keys.find+viText(" search · "):'')+(keys.open?keys.open+viText(" open · "):'')+viText("Esc to close");
    draw(m.selected,m.view.scroll,true);
  }
  const restore=()=>{
    if(!detail&&m.view.search){
      filter.focus({preventScroll:true});
      filter.setSelectionRange(m.view.caret,m.view.caret);
    }else focus();
  };
  const epoch=++focusEpoch;
  restore();
  // The old inset may still hold OS focus even though this frame has an activeElement.
  for(const delay of [65,180])setTimeout(()=>{
    if(epoch!==focusEpoch||(document.hasFocus()&&document.activeElement!==document.body))return;
    if(document.activeElement!==document.body)document.activeElement?.blur();
    restore();
  },delay);
});
filter.oninput=e=>{if(!e.isComposing)draw()};
filter.oncompositionend=()=>draw();
el('answer').onclick=e=>{
  const a=e.target.closest('a[data-path]');
  if(!a)return;
  e.preventDefault();
  send('link',{id:Number(a.dataset.path),label:a.textContent});
};
el('back').onclick=()=>send('list');
el('close').onclick=()=>send('close');
el('follow').onclick=()=>send('follow');
el('remove').onclick=()=>send('remove');
window.addEventListener('keydown',e=>{
  if(e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey)return;
  const key=e.key;
  if(e.target===filter){
    if(key==='Escape'){filter.hidden=true;filter.value='';focus();draw()}
    else if(key==='ArrowDown'||key==='ArrowUp'){focus();select(index+(key==='ArrowDown'?1:-1))}
    else if(key==='Enter')openItem(index);
    else return;
  }else if(key==='Escape')send('close');
  else if(key==='Enter'&&e.target.tagName==='BUTTON')return;
  else if([keys.next,keys.previous,'ArrowDown','ArrowUp'].includes(key)){
    const step=key===keys.next||key==='ArrowDown'?1:-1;
    if(detail)pane.scrollTop+=step*44;else select(index+step);
  }else if(detail){
    if(key===keys.back||key==='Backspace')send('list');
    else if(key===keys.follow&&detail.line)send('follow');
    else if(key===keys.last)pane.scrollTop=pane.scrollHeight;
    else if(key===keys.first)pane.scrollTop=0;
    else return;
  }else if(key===keys.find){filter.hidden=false;filter.focus({preventScroll:true});filter.select();preview(visible[index]?.id)}
  else if(key===keys.open)openItem(index);
  else return;
  e.preventDefault();e.stopPropagation();
},true);
send('ready');
