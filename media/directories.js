'use strict';
function directoryView(send,node,restore){
  const $=s=>document.querySelector(s),dialog=$('#directories'),filter=$('#dirSearch'),list=$('#dirList'),status=$('#dirStatus');
  let request=0,items=[],selected='',buttons=[],first=false;
  const emit=(type,extra={})=>send(type,{request,...extra});
  function open(){
    if(dialog.open)return;
    request++;items=[];selected='';first=true;buttons=[];
    list.replaceChildren();filter.value='';status.textContent=viText("Reading local directories…");
    dialog.showModal();list.focus();emit('directories');
  }
  $('#projectMenu').onclick=open;
  $('#dirClose').onclick=()=>dialog.close();
  $('#dirAdd').onclick=()=>emit('addProject');
  dialog.onclose=()=>{if(!dialog.open){emit('closeDirectories');restore()}};
  function highlight(index,focus=false){
    const b=buttons[Math.max(0,Math.min(index,buttons.length-1))];
    if(!b)return;
    list.querySelector('.selected')?.classList.remove('selected');
    selected=b.dataset.id;b.parentElement.classList.add('selected');
    if(focus)b.focus({preventScroll:true});
    b.scrollIntoView({block:'nearest'});
  }
  function favorite(p){emit('favoriteDirectory',{id:p.id,value:!p.pinned})}
  function render(){
    const wasList=list.contains(document.activeElement),words=filter.value.trim().toLowerCase().split(/\s+/);
    const focus=wasList||first&&document.activeElement!==filter;
    list.replaceChildren();buttons=[];
    let section;
    for(const p of items){
      const text=[p.name,p.alias,p.root,p.displayPath].join(' ').toLowerCase();
      if(!words.every(w=>text.includes(w)))continue;
      if(p.group!==section){section=p.group;list.append(node('div','dirHeading',section))}
      const row=node('div','dirRow',''),b=node('button','dirChoose',''),info=node('span','dirInfo','');
      b.dataset.id=p.id;b.title=p.root;
      b.append(icon('folder'));info.append(node('strong','truncate',p.name),node('small','truncate',p.displayPath));b.append(info);
      if(p.active){b.setAttribute('aria-current','true');b.append(icon('check'))}
      b.onclick=()=>emit('chooseDirectory',{id:p.id});
      b.onfocus=()=>{if(selected!==p.id)highlight(buttons.indexOf(b))};
      const star=node('button','dirStar',p.pinned?'★':'☆');
      star.title=p.pinned?viText("Remove from favorites"):viText("Favorite directory");star.setAttribute('aria-label',star.title+' '+p.name);
      star.setAttribute('aria-pressed',String(p.pinned));
      star.onclick=()=>{selected=p.id;favorite(p)};
      buttons.push(b);row.append(b,star);list.append(row);
    }
    status.textContent=buttons.length?viText("j / k Move · Enter Switch · / Search · Esc Back"):viText("No matching directories");
    if(!buttons.length){if(focus)filter.focus();return}
    const i=buttons.findIndex(b=>b.dataset.id===selected);
    highlight(i<0?0:i,focus);first=false;
  }
  filter.oninput=()=>{selected='';render()};
  function draw(m){
    if(!dialog.open||m.request!==request)return;
    if(m.type==='directorySelected'){dialog.close();return}
    if(m.type==='directoryError'){status.textContent=m.error;return}
    items=m.items;
    $('#dirAgent').textContent=m.agent+viText(" · Switching starts a new chat");
    if(first&&!filter.value)selected=items.find(p=>p.active)?.id||'';
    render();
  }
  dialog.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.altKey)return;
    const k=e.key,searching=e.target===filter;
    if(k==='Escape'){e.preventDefault();dialog.close();return}
    if(k==='/'&&!searching){e.preventDefault();filter.focus();filter.select();return}
    const i=buttons.findIndex(b=>b.dataset.id===selected);
    if(k==='Enter'&&searching){e.preventDefault();buttons[i]?.click();return}
    if(k==='ArrowDown'||k==='ArrowUp'||!searching&&['j','k'].includes(k)){
      e.preventDefault();highlight(i+(['j','ArrowDown'].includes(k)?1:-1),!searching);return;
    }
    if(!searching&&k==='p'&&!e.repeat&&i>=0){e.preventDefault();buttons[i].nextElementSibling.click()}
  };
  return {open,draw,close:()=>dialog.close(),get visible(){return dialog.open}};
}
