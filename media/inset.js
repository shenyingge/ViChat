'use strict';
const host=acquireVsCodeApi(),$=id=>document.querySelector(id);
const box=$('textarea'),dialog=$('#picker'),list=$('#options');
// Monaco sizes a zone to the longest visible line. Keep the bar inside
// the actual editor viewport even with unwrapped code and horizontal scroll.
let poll;
const root=document.documentElement;
const viewport=new IntersectionObserver(([entry])=>{
  clearTimeout(poll);
  const {x,width}=entry.intersectionRect;
  if(!width)return;
  root.style.setProperty('--offset',x+'px');
  root.style.setProperty('--visible',width+'px');
  root.style.setProperty('--map-width',Math.ceil(width*.17)+'px');
  // Equal-width horizontal scrolls do not cross observer thresholds.
  if(width<innerWidth)poll=setTimeout(measure,300);
});
function measure(){viewport.disconnect();viewport.observe(root)}
window.addEventListener('resize',measure);
measure();
let state,waiting=false;
const send=(type,data={})=>host.postMessage({type,...data,session:root.dataset.session});
box.placeholder=viText("Ask about the selection or press Enter to explain…");
$('#attach').title=viText("Attach text or PDF");
function update(s){
  state=s;
  if(s.keys){
    box.placeholder=s.keys.send?viText("Ask about the selection or press ")+s.keys.send+viText(" to explain…"):viText("Ask about the selection…");
    $('#go').title=s.keys.send?viText("Send (")+s.keys.send+')':viText("Send");
  }
  $('.composer').dataset.access=s.access;
  $('#accessPicker span').textContent=s.access==='full'?viText("Unrestricted"):viText("Restricted");
  $('#modelText').textContent=s.model||s.agent;
  $('#effortText').textContent=s.effort||'';
  $('#tierText').textContent=s.speed===viText("Fast")?viText("Fast"):'';
  $('#modelPicker').title=[s.agent,s.model||viText("Default model"),s.effort,s.speed].filter(Boolean).join(' · ');
  box.title=s.label;
  const source=$('#sourceBar span');
  if(source){source.textContent=s.label;source.title=s.label}
  if(s.keys?.menu)$('#modelPicker').title+=' ('+s.keys.menu+')';
  if(s.follow){
    box.placeholder=viText("Follow-up · ")+s.follow.slice(0,80);
    box.title+=viText(" · Includes this question and answer");
  }
  $('#files').replaceChildren(...s.files.map(file=>{
    const chip=document.createElement('button');
    chip.className='chip';chip.textContent=file.name+' ×';chip.title=viText("Remove ")+file.name;
    chip.onclick=()=>request('remove',{id:file.id});return chip;
  }));
  waiting=false;
  $('#go').disabled=false;
  box.focus({preventScroll:true});
}
function request(type,data){
  if(waiting||!state)return;
  waiting=true;$('#go').disabled=true;
  send(type,data);
}
function focusRow(button){
  button.focus({preventScroll:true});
  const r=button.getBoundingClientRect(),bounds=dialog.getBoundingClientRect();
  if(r.bottom>bounds.bottom)dialog.scrollTop+=r.bottom-bounds.bottom+5;
  else if(r.top<bounds.top)dialog.scrollTop-=bounds.top-r.top+5;
}
function cancel(){
  dialog.close();box.focus({preventScroll:true});
}
function menu(){request('menu')}
dialog.oncancel=e=>{e.preventDefault();cancel()};
dialog.onclick=e=>{if(e.target===dialog)cancel()};
$('#modelPicker').onclick=menu;
$('#accessPicker').onclick=()=>{
  if(!state||waiting)return;
  list.replaceChildren();
  dialog.className='access';
  appendPickerGroup(list,viText("Access for this question"),'access',[
    {value:'read',text:viText("Restricted"),selected:state.access==='read'},
    {value:'full',text:viText("Unrestricted"),selected:state.access==='full'}
  ],opt=>{dialog.close();request('access',{value:opt.value})});
  dialog.showModal();focusRow(list.querySelector('[aria-pressed]'));
};
$('#attach').onclick=()=>request('add');
$('#go').onclick=()=>request('submit',{text:box.value});
if($('#sourceBar'))$('#sourceBar button').onclick=()=>send('close');
window.addEventListener('message',({data:m})=>{
  if(m.type==='state')update(m);
  if(m.type==='focus'&&(!document.hasFocus()||document.activeElement===document.body)){
    // The workbench picker can leave this frame inactive after it closes.
    const target=dialog.open?list.querySelector('button:focus,button[aria-pressed]')||list.querySelector('button'):box;
    if(target===document.activeElement)target.blur();
    target?.focus({preventScroll:true});
  }
});
window.addEventListener('keydown',e=>{
  if(e.isComposing||e.keyCode===229)return;
  if(dialog.open){
    const keys=['ArrowDown','ArrowRight','j','ArrowUp','ArrowLeft','k'];
    const n=keys.indexOf(e.key);
    if(n>=0){
      e.preventDefault();
      const items=Array.from(list.querySelectorAll('button'));
      if(!items.length)return;
      focusRow(items[(items.indexOf(document.activeElement)+(n<3?1:-1)+items.length)%items.length]);
    }
    return;
  }
  if(e.key==='Escape'){e.preventDefault();send('close')}
  const keys=state?.keys||{menu:'Alt+M',send:'Enter'};
  if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&e.code==='Key'+keys.menu.slice(-1)){e.preventDefault();menu()}
  const enter=(e.metaKey?'Cmd+':'')+(e.ctrlKey?'Ctrl+':'')+'Enter';
  if(e.target===box&&e.key==='Enter'&&!e.shiftKey&&!e.altKey&&keys.send===enter){
    e.preventDefault();
    if(!e.repeat)$('#go').click();
  }
});
send('ready');
