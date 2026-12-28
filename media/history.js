'use strict';
function icon(name){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),use=document.createElementNS(ns,'use');
  svg.setAttribute('aria-hidden','true');use.setAttribute('href','#i-'+name);svg.append(use);return svg;
}
function trackRow(row,t){
  const agent=document.createElement('span');agent.className='agentTag';agent.textContent=t.agent||'Codex';
  agent.title=agent.dataset.agent=agent.textContent;row.prepend(agent);
  row.dataset.chat=t.id;row.dataset.thread=t.threadId||'';
  const spin=document.createElement('i');spin.className='spinner';spin.hidden=!t.busy;spin.setAttribute('aria-label',viText("Working"));
  row.append(spin);
}
function updateRunning(m){
  for(const b of document.querySelectorAll('button[data-chat]')){
    if(b.dataset.chat===m.id||m.threadId&&b.dataset.thread===m.threadId)b.querySelector('.spinner').hidden=!m.busy;
  }
}
function historyView(send,restore,recentCount=()=>6){
  const $=s=>document.querySelector(s);
  const dialog=$('#threads'),filter=$('#search'),list=$('#results'),next=$('#more'),status=$('#status'),scroll=$('#drawerScroll');
  const expanded=new Map(),counts=new Map(),fetched=new Map(),rows=new Map();
  let timer,cursor,request=0,projects=[],preview=3,allProjects=false,focusAfter=false,toggledGroup=null;
  let quick=false,loading=false,acceptOnLoad=false,selected=0,warning='';
  const normalPlaceholder=filter.placeholder;
  function element(tag,cls,text=''){
    const el=document.createElement(tag);el.className=cls;el.textContent=text;return el;
  }
  function action(cls,name,fn,symbol){
    const b=element('button',cls,symbol?'':name);b.onclick=fn;
    if(symbol){b.title=name;b.setAttribute('aria-label',name);b.append(icon(symbol))}
    return b;
  }
  function load(more=false){
    clearTimeout(timer);next.hidden=true;status.textContent=viText("Loading…");
    if(!more){list.replaceChildren();rows.clear();fetched.clear();request++}
    send('history',{request,quick,query:filter.value.trim(),cursor:more?cursor:undefined});
  }
  function search(show){
    filter.hidden=!show;
    if(show)filter.focus();
    else{filter.value='';load();$('#find').focus()}
  }
  function open(view){
    if(dialog.open)return;
    quick=view==='quick';loading=quick;acceptOnLoad=false;selected=0;
    dialog.classList.toggle('quick',quick);
    filter.placeholder=quick?viText("Search projects or chats"):normalPlaceholder;
    filter.value='';filter.hidden=!quick&&view!=='search';allProjects=false;focusAfter=filter.hidden;
    dialog.showModal();if(!filter.hidden)filter.focus();scroll.scrollTop=0;load();
  }
  $('#history').onclick=()=>open();
  $('#pickHistory').onclick=()=>open('search');
  $('#dismiss').onclick=()=>dialog.close();
  $('#find').onclick=()=>search(filter.hidden);
  $('#drawerNew').onclick=()=>{dialog.close();send('new')};
  dialog.onclose=()=>{clearTimeout(timer);if(!$('#preferences').open)restore()};
  next.onclick=()=>load(true);
  filter.oninput=()=>{
    if(quick){acceptOnLoad=false;selected=0;if(!loading)renderQuick();return}
    clearTimeout(timer);list.replaceChildren();next.hidden=true;timer=setTimeout(()=>load(),160)};
  function age(t){
    if(!t)return viText("Draft");
    const minutes=Math.max(0,Math.floor((Date.now()/1000-t)/60));
    if(minutes<1)return viText("Just now");
    if(minutes<60)return minutes+viText(" min");
    if(minutes<1440)return Math.floor(minutes/60)+viText(" hr");
    if(minutes<2880)return viText("Yesterday");
    if(minutes<10080)return Math.floor(minutes/1440)+viText(" d");
    return new Date(t*1000).toLocaleDateString(viText.locale,{month:'numeric',day:'numeric'});
  }
  function row(t){
    const b=action('thread','',()=>{dialog.close();send('resume',{id:t.id})});
    b.title=[t.agent,t.name,t.cwd].filter(Boolean).join('\n');b.classList.toggle('current',!!t.active);
    if(t.active)b.setAttribute('aria-current','true');
    b.append(element('span','truncate',t.name));trackRow(b,t);b.append(element('small','age',age(t.updated)));
    return b;
  }
  function highlight(index){
    const items=list.querySelectorAll('.thread');
    selected=Math.max(0,Math.min(items.length-1,index));
    list.querySelector('.selected')?.classList.remove('selected');
    items[selected]?.classList.add('selected');
    items[selected]?.scrollIntoView({block:'nearest'});
  }
  function renderQuick(){
    const query=filter.value.trim().toLowerCase();
    const words=query.split(/\s+/);
    const names=new Map(projects.map(p=>[p.id,p.label||p.name]));
    list.replaceChildren();
    list.append(element('div','caption others',query?viText("Search results"):viText("Recent conversations")));
    let count=0;
    for(const t of rows.values()){
      const project=names.get(t.project)||t.cwd?.split('/').pop()||'';
      const text=[t.name,project,t.threadId,t.agent,t.cwd].join(' ').toLowerCase();
      if(query&&!words.every(w=>text.includes(w)))continue;
      const b=row(t);
      if(project)b.querySelector('.age').textContent=project;
      list.append(b);
      if(++count===recentCount()&&!query)break;
    }
    scroll.scrollTop=0;highlight(selected);
    status.textContent=count?viText("↑ ↓ Select · Enter Switch · Esc Back"):query?viText("No chats found"):viText("No other chats");
  }
  function fetchGroup(id,cursors){
    fetched.set(id,{loading:true,cursors});
    send('projectRows',{id,cursors,request});
  }
  function group(p,items){
    const block=element('section','projectGroup'),head=element('div','projectRow'),children=element('div','children');
    block.dataset.group=p.id;
    const toggle=action('folderToggle','',()=>{
      toggledGroup=p.id;
      children.classList.add('toggled');
      children.inert=!children.hidden;
      expanded.set(p.id,children.hidden);
      if(children.hidden&&!fetched.has(p.id))fetchGroup(p.id);
      refresh();toggle.focus({preventScroll:true});
    });
    toggle.title=p.roots?.join('\n')||p.root;toggle.append(icon('folder'),element('span','truncate',p.label||p.name));
    const pin=action('pin icon',p.pinned?viText("Unpin project"):viText("Pin project"),()=>send('pin',{id:p.id,value:!p.pinned}),'pin');
    pin.setAttribute('aria-pressed',String(!!p.pinned));
    const add=action('addChat icon',viText('New chat in {0}').replace('{0}',()=>p.name),()=>send('newInProject',{id:p.id}),'new');
    head.append(toggle,pin,add);block.append(head,children);list.append(block);
    function refresh(){
      children.classList.toggle('toggled',toggledGroup===p.id);
      children.hidden=!(expanded.get(p.id)??(p.active||p.local||items.some(t=>t.busy)));
      children.inert=children.hidden;
      toggle.setAttribute('aria-expanded',String(!children.hidden));
      if(children.hidden)return;
      if(!fetched.has(p.id))fetchGroup(p.id);
      children.replaceChildren();
      const count=counts.get(p.id)||preview,info=fetched.get(p.id);
      const visible=items.slice(0,count);
      for(const t of items)if((t.active||t.busy)&&!visible.includes(t))visible.push(t);
      for(const item of visible)children.append(row(item));
      if(info?.error)children.append(action('moreGroup',viText("Reload"),()=>{fetchGroup(p.id,info.cursors);refresh()}));
      else if(visible.length<items.length||info?.cursors?.some(Boolean)){
        const moreBtn=action('moreGroup',info?.loading&&visible.length>=items.length?viText("Loading…"):viText("Show more"),()=>{
          if(count>=items.length&&!info?.loading)fetchGroup(p.id,info?.cursors);
          counts.set(p.id,count+10);refresh();
        });
        moreBtn.disabled=!!info?.loading&&visible.length>=items.length;
        children.append(moreBtn);
      }else if(!items.length)children.append(element('small','empty',info?.loading?viText("Loading…"):viText("No chats yet")));
    }
    refresh();
  }
  function render(){
    const y=scroll.scrollTop,focused=document.activeElement;
    const fid=focused?.dataset.chat,pid=focused?.closest('.projectGroup')?.dataset.group;
    list.replaceChildren();
    const data=[...rows.values()],query=filter.value.trim();
    $('#projectHeading').hidden=!!query;
    if(query){
      for(const t of data)list.append(row(t));
    }else{
      const groups=new Map(projects.map(p=>[p.id,[]])),other=[];
      for(const t of data)(groups.get(t.project)||other).push(t);
      const shown=projects.filter((p,i)=>allProjects||i<5||p.active||p.local||p.pinned||expanded.get(p.id)||groups.get(p.id).some(t=>t.busy));
      for(const p of shown){
        const items=groups.get(p.id);
        items.sort((a,b)=>Number(!!b.busy)-Number(!!a.busy)||(b.updated||0)-(a.updated||0));
        group(p,items);
      }
      if(allProjects||shown.length<projects.length)list.append(action('moreGroup',allProjects?viText("Collapse projects"):viText('Show all projects ({0})').replace('{0}',projects.length),()=>{allProjects=!allProjects;render()}));
      if(other.length){
        list.append(element('div','caption others',viText("Other chats")));
        const limit=counts.get(null)||preview;
        const visible=other.filter((t,i)=>i<limit||t.active||t.busy);
        for(const t of visible)list.append(row(t));
        if(visible.length<other.length)list.append(action('moreGroup',viText("Show more"),()=>{
          counts.set(null,limit+10);render();
        }));
      }
    }
    status.textContent=warning||(list.childElementCount?'':viText("No conversations found"));
    scroll.scrollTop=y;
    if(focusAfter){
      focusAfter=false;
      (list.querySelector('.current')||list.querySelector('.folderToggle,.thread'))?.focus({preventScroll:true});
    }else if(fid)list.querySelector('[data-chat="'+CSS.escape(fid)+'"]')?.focus({preventScroll:true});
    else if(pid)list.querySelector('[data-group="'+CSS.escape(pid)+'"] .folderToggle')?.focus({preventScroll:true});
  }
  function draw(m){
    if(!dialog.open||(!quick&&filter.value.trim()!==m.query)||m.request!=null&&m.request!==request)return;
    loading=false;
    if(m.error){status.textContent=m.error;return}
    if(!m.append){rows.clear();fetched.clear();warning=m.warning||''}
    for(const t of m.rows)rows.set(t.id,t);
    projects=m.projects||[];preview=m.preview||3;
    if(quick){
      renderQuick();
      if(acceptOnLoad)list.querySelector('.selected')?.click();
      return;
    }
    const target=m.expandRoot&&(projects.find(x=>x.id===m.expandId)||projects.find(x=>x.root===m.expandRoot)||projects.find(x=>x.roots?.includes(m.expandRoot)));
    if(target){expanded.set(target.id,true);allProjects=true}
    cursor=m.cursor;next.hidden=!cursor;render();
    if(target)list.querySelector('[data-group="'+CSS.escape(target.id)+'"] .folderToggle')?.scrollIntoView({block:'center'});
  }
  function projectRows(m){
    if(!dialog.open||m.request!==request||filter.value.trim()||!fetched.has(m.id))return;
    const info=fetched.get(m.id);info.loading=false;info.error=m.error;
    if(!m.error){
      info.cursors=m.cursors;
      for(const t of m.rows)if(!rows.has(t.id))rows.set(t.id,t);
    }
    render();
  }
  function running(m){
    for(const t of rows.values())if(t.id===m.id||m.threadId&&m.threadId===t.threadId)t.busy=m.busy;
    updateRunning(m);
  }
  dialog.onkeydown=e=>{
    if(e.isComposing)return;
    const active=document.activeElement,k=e.key;
    if(k==='Escape'){e.preventDefault();dialog.close();return}
    if(quick&&active===filter){
      if(k==='Enter'){
        e.preventDefault();
        if(loading)acceptOnLoad=true;
        else list.querySelector('.selected')?.click();
      }else if(k==='ArrowDown'||k==='ArrowUp'){
        e.preventDefault();selected=Math.max(0,selected+(k==='ArrowDown'?1:-1));
        if(!loading)highlight(selected);
      }
      return;
    }
    if(k==='Enter'&&active===filter){e.preventDefault();list.querySelector('.thread')?.click();return}
    if(active!==filter&&k==='/'){e.preventDefault();search(true);return}
    if(active===filter&&!k.startsWith('Arrow'))return;
    if(active!==filter&&['h','l','ArrowLeft','ArrowRight'].includes(k)){
      const folder=active.closest('.projectGroup')?.querySelector('.folderToggle');if(!folder)return;
      e.preventDefault();const expand=k==='l'||k==='ArrowRight';
      if(expand!==(folder.getAttribute('aria-expanded')==='true'))folder.click();folder.focus();return;
    }
    if(!['j','k','ArrowDown','ArrowUp'].includes(k))return;
    e.preventDefault();
    const options=[...list.querySelectorAll('.thread,.folderToggle,.moreGroup')].filter(b=>b.offsetWidth&&!b.closest('[hidden]'));
    const idx=options.indexOf(active),delta=k==='j'||k==='ArrowDown'?1:-1;
    options[Math.min(options.length-1,Math.max(0,idx+delta))]?.focus();
  };
  return {open,draw,projectRows,running};
}
