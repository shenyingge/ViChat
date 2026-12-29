'use strict';
// Shared by the sidebar and the editor inset. All provider strings are plain text.
function appendPickerGroup(container,label,config,choices,activate){
  if(!choices.length)return;
  const heading=document.createElement('div');
  heading.className='caption';heading.textContent=label;container.append(heading);
  for(const option of choices){
    const b=document.createElement('button'),text=document.createElement('span');
    b.dataset.value=option.value;b.dataset.config=config;b.disabled=!!option.disabled;
    text.textContent=option.text;b.append(text);
    if(option.selected){
      b.setAttribute('aria-pressed','true');
      const ns='http://www.w3.org/2000/svg';
      const svg=document.createElementNS(ns,'svg'),use=document.createElementNS(ns,'use');
      use.setAttribute('href','#i-check');svg.setAttribute('aria-hidden','true');svg.append(use);b.append(svg);
    }
    if(option.title){
      const hint=document.createElement('small');hint.textContent=option.title;text.append(hint);
    }
    b.onclick=()=>activate(option);
    container.append(b);
  }
}
function composeView(send){
  const $=s=>document.querySelector(s),input=$('textarea'),area=$('.composer'),attach=$('#attach'),model=$('#model'),effort=$('#effort'),tier=$('#tier'),access=$('#access'),files=$('#files'),retry=$('#retryModels');
  const agent=$('#agent');
  const names={none:viText("None"),minimal:viText("Lowest"),low:viText("Low"),medium:viText("Medium"),high:viText("High"),xhigh:viText("Very high"),max:viText("Maximum"),ultra:viText("Extreme")};
  const tierNames={default:viText("Standard"),priority:viText("Fast")};
  let latest,reading=false,signature='',fileSig='';
  const picker=$('#picker'),options=$('#options'),accessPicker=$('#accessPicker'),modelPicker=$('#modelPicker');
  function showAgents(){
    if(!latest||picker.open)return;
    if(latest.busy||latest.composer?.picking||reading||agent.disabled){
      alertNote(viText("Wait for the current action to finish before switching agents"));return;
    }
    menu(modelPicker,[[viText("Switch agent · Start separate chat"),agent]],true);
  }
  function pickerScroll(){
    picker.classList.toggle('more',picker.scrollHeight-picker.scrollTop-picker.clientHeight>1);
  }
  picker.addEventListener('scroll',pickerScroll);
  new ResizeObserver(pickerScroll).observe(picker);
  function menu(anchor,selects,agentsOnly=false){
    picker.dataset.kind=agentsOnly?'agents':'menu';
    options.replaceChildren();
    $('#attachments').hidden=!!selects;
    if(latest.busy&&anchor===modelPicker){
      const hint=document.createElement('div');
      hint.className='caption';
      hint.textContent=viText("Changes apply to the next message. The current reply keeps its model.");
      options.append(hint);
    }
    for(const [label,select] of selects||[]){
      if(!select.options.length)continue;
      appendPickerGroup(options,label,select.dataset.config||select.id,
        Array.from(select.options,option=>({
          value:option.value, text:agentsOnly?(option.index+1)+'　'+option.text:option.text,
          title:agentsOnly?'':option.title,selected:option.selected,disabled:select.disabled||option.disabled
        })),option=>{
          picker.close();
          if(select.disabled||(latest.busy&&anchor!==modelPicker)||latest.composer?.picking)return;
          if(agentsOnly){
            if(!option.selected)send('agent',{value:option.value});
            return;
          }
          select.value=option.value;select.dispatchEvent(new Event('change'));
        });
    }
    const c=latest?.composer;
    if(anchor===accessPicker&&c?.agentName&&c.canRemember){
      const mode=c.cliOptions?.find(x=>x.category==='mode');
      const saved=mode?.options.find(x=>x.value===c.projectMode);
      const add=(label,type)=>{
        const b=document.createElement('button');b.textContent=label;b.dataset.action=type;
        b.onclick=()=>{picker.close();send(type,{value:mode.currentValue});input.focus()};
        options.append(b);
      };
      if(mode){
        const heading=document.createElement('div');heading.className='caption';
        heading.textContent=viText("This project · ")+c.agentName;options.append(heading);
        if(mode.currentValue!==c.projectMode)add(viText("Use this mode by default for this project"),'rememberCliMode');
        if(c.projectMode)add(viText("Forget project mode · ")+(modeInfo[c.agent]?.[c.projectMode]?.[0]||saved?.name||c.projectMode),'forgetCliMode');
      }
    }
    picker.setAttribute('aria-label',agentsOnly?viText("Choose an agent using a number or the arrow keys"):anchor.title);
    const r=anchor.getBoundingClientRect();
    // Keep the draft visible unless the composer fills the viewport.
    const top=area.getBoundingClientRect().top;
    const edge=top>=150?top:Math.max(r.top,Math.min(120,innerHeight-8));
    picker.style.bottom=(innerHeight-edge+6)+'px';
    picker.style.maxHeight=Math.min(Math.max(96,innerHeight*0.6),edge-14)+'px';
    picker.classList.remove('more');
    picker.showModal();
    picker.scrollTop=0;
    pickerScroll();
    picker.style.left=Math.max(8,Math.min(r.left,innerWidth-picker.offsetWidth-8))+'px';
    (options.querySelector('[aria-pressed=true]:not(:disabled)')||picker.querySelector('button:not(:disabled)'))?.focus();
  }
  picker.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return;
    const agentsOnly=picker.dataset.kind==='agents';
    const list=[...picker.querySelectorAll('button:enabled')].filter(b=>b.offsetWidth);
    if(agentsOnly&&/^[1-9]$/.test(e.key)&&Number(e.key)<=list.length){
      e.preventDefault();e.stopPropagation();
      if(!e.repeat)list[Number(e.key)-1]?.click();
      return;
    }
    const down=e.key==='ArrowDown'||(agentsOnly&&e.key==='j');
    if(!down&&e.key!=='ArrowUp'&&!(agentsOnly&&e.key==='k'))return;
    if(list.length){e.preventDefault();list[(list.indexOf(document.activeElement)+(down?1:-1)+list.length)%list.length].focus()}
  };
  picker.onclick=e=>{if(e.target===picker)picker.close()};
  const modeInfo={
    cursor:{
      agent:['Agent',viText("Use tools, edit files and run commands with Cursor approvals")],
      plan:[viText("Plan"),viText("Read-only analysis and implementation planning")],
      ask:[viText("Ask mode"),viText("Answer questions without editing files or running commands")]
    },
    antigravity:{
      default:[viText("Default"),viText("Ask before edits or commands according to your settings")],
      'accept-edits':[viText("Auto-edit"),viText("Automatically approve workspace edits")],
      auto:[viText("Auto"),viText("Approve edits and safe commands. Ask before irreversible actions.")],
      plan:[viText("Plan"),viText("Plan before running a task")]
    }
  };
  function remoteMenus(c){
    const modes=[],params=[];
    for(const x of c.cliOptions||[]){
      const isMode=x.category==='mode',select=document.createElement('select');
      select.dataset.config=x.id;
      const label=isMode?viText("Mode and permissions"):({thinking:viText("Thinking"),context:viText("Context length"),fast:viText("Speed")}[x.id]||
        (x.category==='thought_level'||['reasoning','reasoning_effort','effort','thought_level'].includes(x.id)?viText("Reasoning depth"):x.name));
      for(const o of x.options){
        const info=isMode&&modeInfo[c.agent]?.[o.value];
        let text=info?.[0]||o.name||o.value;
        if(label===viText("Reasoning depth"))text=names[o.value]||text;
        if(x.id==='fast')text=({false:viText("Standard"),true:viText("Fast")})[o.value]||text;
        if(x.id==='thinking')text=({false:viText("Off"),true:viText("On")})[o.value]||text;
        const opt=new Option(text,o.value);
        opt.title=info?.[1]||(x.id==='fast'&&o.value==='true'?viText("May use more of your quota"):o.description||'');
        select.add(opt);
      }
      select.value=x.currentValue;
      select.onchange=()=>{send('cliOption',{configId:x.id,value:select.value});input.focus()};
      (isMode?modes:params).push([label,select]);
    }
    const rank={[viText("Reasoning depth")]:0,[viText("Speed")]:1,[viText("Thinking")]:2};
    params.sort((a,b)=>(rank[a[0]]??3)-(rank[b[0]]??3));
    return {modes,params};
  }
  let remoteGroups={modes:[],params:[]};
  accessPicker.onclick=()=>menu(accessPicker,latest.composer?.agentName?remoteGroups.modes:[[viText("Access"),access]]);
  modelPicker.onclick=()=>menu(modelPicker,[...(latest.busy?[]:[[viText("Agent · Switching starts a new chat"),agent]]),...remoteGroups.params,[viText("Model"),model],[viText("Reasoning effort"),effort],[viText("Speed"),tier]]);
  attach.onclick=()=>menu(attach);
  $('#addFile').onclick=()=>{picker.close();send('attach');input.focus()};
  $('#context').onclick=()=>{picker.close();send('addContext');input.focus()};
  function alertNote(text){
    const note=$('#composeNote');note.textContent=text;
    clearTimeout(note.timer);note.timer=setTimeout(()=>note.textContent='',3500);
  }
  function sizes(n){return n>=1048576?(n/1048576).toFixed(1)+' MiB':Math.max(1,Math.ceil(n/1024))+' KiB'}
  function draw(m){
    if(picker.open&&(latest?.key!==m.key||latest?.busy!==m.busy||m.composer?.picking))picker.close();
    const latestKey=latest?.key;
    latest=m;
    const c=m.composer||{files:[],access:'read'},lock=m.busy||c.picking||reading;
    $('#writer').hidden=!m.writerBusy&&!m.writerMessage;
    $('#writerMessage').textContent=m.writerMessage||viText("Another Codex session is using this chat. Your draft and attachments are saved.");
    const dismiss=!!m.writerMessage&&!m.writerBusy&&!m.deliveryUnknown&&!m.recovering&&!c.agentName;
    $('#writerActions').hidden=!m.writerBusy&&!m.deliveryUnknown&&!dismiss;
    $('#retryWriter').hidden=dismiss;
    $('#forkWriter').hidden=!m.writerBusy||!!m.deliveryUnknown;
    $('#dismissConnection').hidden=!dismiss;
    const partial=$('#partial');
    partial.hidden=!m.partialAnswer;
    if(!m.partialAnswer||latestKey!==m.key)partial.open=false;
    if(partial.querySelector('pre').textContent!==(m.partialAnswer||''))partial.querySelector('pre').textContent=m.partialAnswer||'';
    $('#retryWriter').disabled=$('#forkWriter').disabled=!!lock;
    input.readOnly=!!m.recovering;
    const active=c.models?.find(x=>x.id===c.model);
    const state=JSON.stringify([m.key,c.models,c.model,c.effort,c.tier,c.failed,c.cliOptions]);
    if(signature!==state){
      if(picker.open)picker.close();
      signature=state;
      remoteGroups=remoteMenus(c);
      model.replaceChildren();
      if(!active){const fallback=new Option(c.model||(!c.models&&!c.failed?viText("Loading models…"):viText("Use the current or default model")),'');fallback.disabled=true;model.add(fallback)}
      for(const opt of c.models||[])model.add(new Option(opt.name,opt.id));
      model.value=active?.id||'';
      model.title=viText("Model · ")+(active?.id||c.model||viText("Use current settings"));
      effort.replaceChildren();
      for(const value of active?.efforts||[])effort.add(new Option(names[value]||value,value));
      effort.hidden=!effort.options.length;
      effort.value=c.effort||active?.standard||'';
      tier.replaceChildren();
      if(active?.tiers?.length){
        const std=new Option(viText("Standard"),'default');std.title=viText("Default speed and usage");tier.add(std);
        for(const item of active.tiers){
          const opt=new Option(tierNames[item.id]||item.name,item.id);
          opt.title=item.description||'';
          tier.add(opt);
        }
      }
      tier.hidden=!tier.options.length;
      tier.value=active?.tiers?.some(x=>x.id===c.tier)?c.tier:'default';
    }
    const remote=!!c.agentName;
    if(c.tools&&!agent.options.length){
      for(const tool of c.tools)agent.add(new Option(tool.name,tool.id));
    }
    agent.value=c.agent||'codex';agent.disabled=!!lock;
    const cursorOption=agent.querySelector('option[value="cursor"]');
    if(cursorOption)cursorOption.title=c.agent==='cursor'&&['default','default[]'].includes(c.model)&&!remoteGroups.params.length
      ?viText("Auto selects the model. Choose a specific model to see available reasoning levels and speeds."):'';

    retry.hidden=!c.failed;
    const modelLock=!!(c.picking||reading||m.recovering||m.deliveryUnknown);
    model.disabled=modelLock||!c.models?.length;
    access.value=c.access;
    access.disabled=attach.disabled=!!lock;
    effort.disabled=tier.disabled=modelLock;
    access.options[2].title=c.confirmFull===false?viText("Can access files outside the project and use the network. Confirmation is disabled."):c.access==='full'&&c.fullConfirmed?viText("Approved for this chat. Switch access to revoke."):viText("Can access files outside the project and use the network. Choose the scope on first send.");
    access.title=access.selectedOptions[0]?.title||viText("Access");
    area.dataset.access=c.access;
    $('#go').disabled=!!c.picking||reading||!!m.deliveryUnknown;
    const sig=JSON.stringify([m.key,c.files,lock]);
    if(sig!==fileSig){
      fileSig=sig;files.replaceChildren();
      for(const item of c.files){
        const chip=document.createElement('button');
        chip.className='chip';chip.disabled=lock;chip.title=viText("Remove ")+item.name+' · '+item.kind+' · '+sizes(item.size);
        const name=document.createElement('span');name.textContent=item.name;
        const remove=()=>{send('remove',{id:item.id});input.focus()};
        if(item.preview){
          const group=document.createElement('span'),dismiss=document.createElement('button');
          group.className='draftImage';
          dismiss.textContent='×';dismiss.title=chip.title;dismiss.disabled=lock;
          dismiss.setAttribute('aria-label',viText("Remove ")+item.name);
          dismiss.onclick=remove;
          chip.title=viText("Preview")+' · '+item.name;
          chip.dataset.imageId=item.id;
          chip.append(name,document.createTextNode(' · '+sizes(item.size)+' · '+viText("Preview")));
          chip.onclick=()=>send('draftImage',{id:item.id});
          group.append(chip,dismiss);files.append(group);
        }else{
          chip.append(name,document.createTextNode(' '+item.kind+' · '+sizes(item.size)+' ×'));
          chip.onclick=remove;files.append(chip);
        }
      }
    }
    accessPicker.disabled=access.disabled;
    modelPicker.disabled=modelLock||(m.busy&&(!c.models?.length||c.failed));
    accessPicker.querySelector('span').textContent=access.selectedOptions[0]?.text||viText("Read-only");
    accessPicker.title=c.confirmFull===false&&c.access==='full'?viText("Full access · Confirmation disabled"):c.access==='full'&&c.fullConfirmed?viText("Full access · Approved for this chat. Switch access to revoke."):access.title;
    accessPicker.setAttribute('aria-label',viText("Access · ")+accessPicker.querySelector('span').textContent);
    $('#modelText').textContent=active?.name||c.model||(!c.models&&!c.failed?viText("Loading models…"):viText("Default model"));
    $('#effortText').textContent=effort.selectedOptions[0]?.text||'';
    const fast=tier.value&&tier.value!=='default';
    $('#tierText').textContent=fast?(tier.selectedOptions[0]?.text||viText("Fast")):'';
    modelPicker.title=[model.title,$('#effortText').textContent,fast?$('#tierText').textContent+' · '+(tier.selectedOptions[0]?.title||''):''].filter(Boolean).join(' ');
    if(remote){
      const mode=remoteGroups.modes[0]?.[1].selectedOptions[0];
      accessPicker.disabled=!!lock||!!c.failed||!remoteGroups.modes.length;
      accessPicker.querySelector('span').textContent=mode?.text||viText("CLI permissions");
      accessPicker.title=mode?viText("Mode and access · ")+mode.text+' · '+mode.title:viText("Permissions managed by ")+c.agentName+viText(" CLI");
      if(c.projectMode&&mode?.value===c.projectMode)accessPicker.title+=viText(" · Remembered for this project");
      if(['accept-edits','auto'].includes(mode?.value))area.dataset.access='full';
      const param=id=>remoteGroups.params.find(([label])=>label===id)?.[1].selectedOptions[0];
      $('#effortText').textContent=param(viText("Thinking"))?.value==='false'?viText("Thinking off"):param(viText("Reasoning depth"))?.text||'';
      $('#tierText').textContent=param(viText("Speed"))?.value==='true'?viText("Fast"):'';
      accessPicker.setAttribute('aria-label',accessPicker.title);
      const provider=document.createElement('span');
      provider.className='providerName';provider.textContent=c.agentName+' · ';
      $('#modelText').replaceChildren(provider,active?.name||(c.failed?viText("Disconnected"):viText("Connecting…")));
      modelPicker.title=[c.agentName,active?.name,...remoteGroups.params.map(([label,el])=>label+' '+(el.selectedOptions[0]?.text||''))].filter(Boolean).join(' · ');
      if(c.failed){
        $('#go').disabled=true;model.disabled=true;
        $('#modelText').textContent=c.agentName+viText(" · Disconnected");
      }
    }
    $('#nextTurn').hidden=!m.busy||!c.nextTurn;
    if(m.busy)modelPicker.title=viText("Next message · ")+modelPicker.title;
    modelPicker.setAttribute('aria-label',modelPicker.title);
  }
  for(const [type,el] of Object.entries({agent,model,effort,tier,access})){
    el.addEventListener('change',()=>{send(type,{value:el.value});input.focus()});
  }
  for(const id of ['retryWriter','forkWriter','dismissConnection']){
    $('#'+id).onclick=()=>{send(id);input.focus()};
  }
  retry.onclick=()=>send('reloadModels');

  async function transfer(list){
    if(!latest||reading||latest.busy||latest.composer?.picking)return;
    const key=latest.key,existing=latest.composer?.files?.length||0;
    if(existing+list.length>8||list.some(x=>x.size>10*1048576)||list.reduce((a,b)=>a+b.size,0)>16*1048576){
      alertNote(viText("Up to 8 files, 10 MiB each and 16 MiB total"));return;
    }
    reading=true;draw(latest);
    try{
      const items=[];
      for(const file of list){
        const ext=({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'})[file.type]||'bin';
        const data=await new Promise((ok,fail)=>{
          const reader=new FileReader();
          reader.onload=()=>ok(String(reader.result||'').split(',')[1]||'');reader.onerror=fail;reader.readAsDataURL(file);
        });
        if(!data)throw Error('empty');
        items.push({name:file.name||'image.'+ext,data});
      }
      if(latest.key===key){send('drop',{items});input.focus()}
    }catch{alertNote(viText("Could not read attachment"))}
    finally{reading=false;draw(latest)}
  }
  input.addEventListener('paste',e=>{
    const list=[...e.clipboardData.files];
    if(list.length){e.preventDefault();transfer(list)}
  });
  let dragDepth=0;
  area.addEventListener('dragenter',e=>{if(e.dataTransfer.types.includes('Files')){dragDepth++;area.classList.add('drag')}});
  area.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();area.classList.add('drag')}});
  area.addEventListener('dragleave',()=>{dragDepth=Math.max(0,dragDepth-1);if(!dragDepth)area.classList.remove('drag')});
  area.addEventListener('drop',e=>{
    dragDepth=0;area.classList.remove('drag');
    const list=[...e.dataTransfer.files];if(list.length){e.preventDefault();transfer(list)}
  });
  return {draw,showAgents};
}
