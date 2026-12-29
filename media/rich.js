'use strict';
function richView(send,node){
  const $=s=>document.querySelector(s);
  const dialog=$('#preview'),display=$('#display'),requests=$('#requests');
  let serial=0;
  const cache=new Map();
  const str=x=>typeof x==='string'?x:JSON.stringify(x,null,2)||'';
  function button(text,fn){
    const b=node('button','',text);b.type='button';
    b.onclick=e=>{e.stopPropagation();fn(b)};return b;
  }
  function show(el){
    display.replaceChildren(el);if(!dialog.open)dialog.showModal();
  }
  $('#close').onclick=()=>dialog.close();
  dialog.onclose=()=>display.replaceChildren();
  function cleanHtml(text){
    return DOMPurify.sanitize(text,{WHOLE_DOCUMENT:true,USE_PROFILES:{html:true,svg:true},
      FORBID_TAGS:['script','object','embed','iframe','meta','base','link','form','audio','video'],
      FORBID_ATTR:['href','srcset','action','formaction','target','xlink:href']});
  }
  function html(text){
    const frame=document.createElement('iframe');
    frame.setAttribute('sandbox','');frame.referrerPolicy='no-referrer';frame.title=viText("Static HTML preview");
    const clean=cleanHtml(text);
    frame.srcdoc='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; base-uri \'none\'; form-action \'none\'">'+clean;
    show(frame);
  }
  function image(src,alt){
    const img=document.createElement('img');img.alt=alt||viText("Image");
    img.onclick=e=>{e.stopPropagation();show(img.cloneNode())};
    if(/^data:image\/(png|jpeg|gif|svg\+xml|webp);base64,/i.test(src))img.src=src;
    else if(/^https?:\/\//i.test(src))return button(viText("View in browser · ")+img.alt,()=>send('external',{url:src}));
    else{
      img.dataset.image=src;
      if(cache.has(src))img.src=cache.get(src);
      else send('preview',{target:src,html:false});
    }
    return img;
  }
  function draftImage(m){
    if(!/^data:image\/(png|jpeg|webp);base64,/.test(m.url))return;
    const img=document.createElement('img');
    img.className='draftPreview';img.dataset.imageId=m.id;
    img.alt=m.name;img.src=m.url;show(img);
  }
  function preview(m){
    if(m.html)return m.value?html(m.value):show(node('p','',viText("Only HTML files in the working directory or workspace up to 8 MB can be previewed.")));
    if(m.value&&cache.size<16)cache.set(m.target,m.value);
    for(const el of document.querySelectorAll('img[data-image]'))if(el.dataset.image===m.target){
      if(m.value)el.src=m.value;
      else el.replaceWith(button(viText("Open image · ")+el.alt,()=>send('jump',{target:m.target,image:true})));
    }
  }
  mermaid.initialize({startOnLoad:false,securityLevel:'strict',theme:document.body.classList.contains('vscode-light')?'default':'dark',
    flowchart:{htmlLabels:false},htmlLabels:false,suppressErrorRendering:true,maxTextSize:60000});
  async function diagram(pre,text){
    const container=node('figure','',viText("Rendering diagram…"));pre.before(container);
    try{
      const {svg}=await mermaid.render('diagram'+(++serial),text);
      if(!pre.isConnected)return;
      const bytes=new TextEncoder().encode(svg);
      let bin='';for(const b of bytes)bin+=String.fromCharCode(b);
      const url='data:image/svg+xml;base64,'+btoa(bin);
      container.replaceChildren(image(url,viText("Diagram")));
      const d=document.createElement('details');d.append(node('summary','',viText("Mermaid source")));pre.before(d);d.append(pre);
    }catch{if(pre.isConnected)container.textContent=viText("Could not parse diagram. Showing the original content.")}
  }
  function elapsed(ms){
    if(!Number.isFinite(ms)||ms<0)return viText("View steps");
    const seconds=Math.floor(ms/1000),minutes=Math.floor(seconds/60);
    if(!seconds)return viText("Less than 1 second");
    return viText("Elapsed time ")+[minutes>=60?Math.floor(minutes/60)+viText(" hr"):'',minutes%60?minutes%60+viText("m"):'',
      seconds%60?seconds%60+viText("s"):''].filter(Boolean).join(' ');
  }
  function actionTitle(i,running){
    const verb=(current,done)=>running?current:done;
    if(i.type==='commandExecution'){
      const action=i.actions?.length===1?i.actions[0]:null;
      if(action?.type==='read'&&action.name)return verb(viText("Reading"),viText("Read file"))+' '+action.name;
      if(action?.type==='search'&&action.query)return verb(viText("Searching"),viText("Searched"))+' '+action.query;
      if(action?.type==='listFiles')return verb(viText("Listing"),viText("Listed"))+' '+(action.path||viText("File"));
      const raw=(i.command||'').replace(/^(?:\S*\/)?(?:zsh|bash|sh) -l?c (['"])([\s\S]*)\1$/,'$2').trim();
      const task=raw.replace(/^cd\s+[^;&\n]+(?:&&|;)\s*/,'');
      const head=task.split(/[\n;&|]/,1)[0].trim();
      const secret=/--?(?:password|passwd|token|secret|api[-_]?key|authorization)\b|-H\s|:\/\/[^/ ]+@|(?:^|\s)[A-Za-z0-9_]*(?:TOKEN|PASSWORD|PASSWD|SECRET|API_?KEY|AUTH|COOKIE|PRIVATE_?KEY)[A-Za-z0-9_]*=|^(?:token|password|passwd|secret|api_?key|key)=/i;
      if(secret.test(head))return verb(viText("Running command"),viText("Ran command"));
      const cmd=head.slice(0,100);
      return verb(viText("Running"),viText("Ran"))+' '+(cmd||viText("Command"))+(cmd&&cmd!==task?' …':'');
    }
    if(i.type==='fileChange'){
      const paths=i.files?.map(f=>f.path.split('/').pop())||[];
      return verb(viText("Editing"),viText("Edited"))+' '+(paths.length===1?paths[0]:paths.length?paths.length+viText(" files"):viText("File"));
    }
    if(i.type==='webSearch')return verb(viText("Searching"),viText("Searched"))+(typeof i.body==='string'?' '+i.body:'');
    return i.label||viText("Tool call");
  }
  function terminal(text){
    const clean=text.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g,'')
      .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,'').replace(/\r\n/g,'\n');
    if(!clean.includes('\r'))return clean;
    return clean.split('\n').map(line=>line.replace(/\r+$/,'').split('\r').pop()).join('\n');
  }
  function updateOutput(target,value){
    const text=terminal(str(value)),prev=target.textContent;
    const nearEnd=target.scrollHeight-target.clientHeight-target.scrollTop<4;
    if(target.firstChild&&text.startsWith(prev))target.firstChild.appendData(text.slice(prev.length));
    else target.textContent=text;
    if(nearEnd)target.scrollTop=target.scrollHeight;
  }
  let clock;
  function remoteActivity(root,r,expanded){
    const items=r.activity||[],p=r.progress;
    if(!p&&!items.length){root.replaceChildren();return}
    let details=root.firstElementChild;
    if(!details?.classList.contains('remoteActivity')){
      details=node('details','activity remoteActivity','');details.dataset.part='all';
      details.open=expanded.has('all')&&!!items.length;
      details.append(node('summary','duration',''));
      root.replaceChildren(details);
    }
    const label=details.firstElementChild;
    const steps=items.length?' · '+items.length+viText(" steps"):'';
    const failed=items.some(i=>i.status==='failed')?viText(" · Some failed"):'';
    const states={completed:viText("Complete"),failed:viText("Failed"),pending:viText("Waiting"),inProgress:viText("In progress")};
    for(const [idx,item] of items.entries()){
      let row=details.children[idx+1];
      if(!row){row=node('div','actionLine','');details.append(row)}
      const status=!p&&['pending','inProgress'].includes(item.status)?viText("No result reported"):states[item.status];
      const text=(idx+1)+'. '+item.label+' · '+status;
      if(row.textContent!==text)row.textContent=text;
    }
    const tick=()=>{
      const now=Date.now(),idle=p&&Math.max(0,Math.floor((now-p.last)/1000));
      const warning=p&&!p.approvals&&idle>=60;
      const text=(p?(p.approvals?viText("Waiting for approval"):p.phase)+' · '+Math.floor((now-p.start)/1000)+viText("s"):r.durationMs?elapsed(r.durationMs):viText("Activity"))
        +steps+failed+(warning?' · '+idle+viText("s without updates. Keep waiting or stop."):'');
      if(label.textContent!==text)label.textContent=text;
      label.classList.toggle('stale',!!warning);
      label.classList.toggle('working',!!p);
    };
    details.live=!!p;
    tick();
    if(p){
      clearInterval(clock);
      clock=setInterval(()=>{if(!details.isConnected||!details.live){clearInterval(clock);return}tick()},1000);
    }
  }
  function activity(root,r,expanded,markdown){
    if(r.progress||r.activity?.[0]?.type==='remoteTool')return remoteActivity(root,r,expanded);
    const items=r.activity||[],live=r.id==='pending';
    if(!items.length&&!live){root.replaceChildren();return}
    // Keep the active output element mounted while the command writes to it.
    const current=root.firstElementChild;
    if(live&&current?.matches('div.activity')&&root.items?.length===items.length&&
        root.hasAnswer===!!(r.text||r.questions?.length)){
      const updates=[];
      const same=items.every((item,index)=>{
        const old=root.items[index];
        if(item.id!==old.id||item.type!==old.type||item.status!==old.status)return false;
        if(item.type==='commandExecution'||item.type==='agentMessage'){
          const {body,...meta}=item,{body:before,...prior}=old;
          if(!before||!body||JSON.stringify(meta)!==JSON.stringify(prior))return false;
          if(body===before)return true;
          const target=root.parts.get(item.id);
          if(!target)return false;
          updates.push(()=>item.type==='agentMessage'?markdown(target,body):updateOutput(target,body));
          return true;
        }
        return JSON.stringify(item)===JSON.stringify(old);
      });
      if(same){for(const update of updates)update();root.items=items;return}
    }
    root.items=live?items:null;root.hasAnswer=!!(r.text||r.questions?.length);root.parts=new Map();
    const failed=i=>i.status==='failed'||i.status==='declined';
    const container=node(live?'div':'details','activity','');
    if(!live){
      container.open=expanded.has('all');container.dataset.part='all';
      const title=node('summary','duration',elapsed(r.durationMs));
      if(items.some(failed))title.append(node('span','failure',viText("Some failed")));
      container.append(title);
    }
    const running=i=>live&&i.status==='inProgress';
    // Keep active commands at the bottom of their current segment so completed ones stay grouped cleanly.
    let ordered=items;
    if(live&&items.some(running)){
      ordered=[];
      let active=[];
      const isBreak=i=>i.type==='agentMessage'||i.type==='contextCompaction';
      for(const item of items){
        if(isBreak(item)){
          if(active.length){ordered.push(...active);active=[]}
          ordered.push(item);
        }else if(running(item)&&item.type==='commandExecution'){
          active.push(item);
        }else{
          ordered.push(item);
        }
      }
      if(active.length)ordered.push(...active);
    }
    // Group only neighboring successful commands. Keep failures and active tools visible.
    const batchable=i=>i?.type==='commandExecution'&&i.status==='completed';
    let end=0,target=container;
    for(let index=0;index<ordered.length;index++){
      const i=ordered[index];
      if(index>=end){
        target=container;end=index+1;
        if(batchable(i))while(batchable(ordered[end]))end++;
        if(end-index>1){
          const id='batch-'+i.id;
          target=node('details','batch','');target.dataset.part=id;
          target.open=expanded.has(id)||ordered.slice(index,end).some(entry=>expanded.has(entry.id));
          target.append(node('summary','',viText("Ran ")+(end-index)+viText(" commands")));container.append(target);
        }
      }
      if(i.type==='agentMessage'){
        if(!i.body)continue;
        const message=node('div','commentary','');
        root.parts.set(i.id,message);markdown(message,i.body);container.append(message);continue;
      }
      const d=node('details','operation','');d.dataset.part=i.id;d.open=expanded.has(i.id);
      const title=actionTitle(i,running(i));
      const summary=node('summary',running(i)?'working':'','');
      const label=node('span','actionLabel',title);label.title=title;summary.append(label);
      if(failed(i))summary.append(node('span','failure',i.status==='declined'?viText("Denied"):viText("Failed")));
      d.append(summary);
      if(i.body){
        const output=node('pre','output',i.type==='commandExecution'?terminal(str(i.body)):str(i.body));
        root.parts.set(i.id,output);d.append(output);
      }
      if(i.path)d.append(image(i.path,i.path));
      if(i.image)d.append(image(/^data:image\//i.test(i.image)?i.image:'data:image/png;base64,'+i.image,viText("Generate image")));
      for(const f of i.files||[]){
        const a=node('a','',f.path);a.dataset.path=f.path;
        const pre=node('pre','diff','');
        for(const line of (f.diff||'').split('\n'))pre.append(node('div',line.startsWith('+')?'added':line.startsWith('-')?'removed':'',line||' '));
        d.append(a,pre);
      }
      if(d.childElementCount>1)target.append(d);
      else {const line=node('div','actionLine '+summary.className,'');line.append(...summary.childNodes);target.append(line)}
    }
    if(live&&!r.text&&!r.questions?.length&&!items.some(running)){
      const status=node('div','working idle',viText("Processing"));status.setAttribute('role','status');container.append(status);
    }
    const offsets=new Map([...root.querySelectorAll('.operation[open] .output')].map(el=>[el.parentElement.dataset.part,[el.scrollLeft,el.scrollTop]]));
    root.replaceChildren(container);
    for(const [id,el] of root.parts){
      const pos=offsets.get(id);
      if(pos){el.scrollLeft=pos[0];el.scrollTop=pos[1]}
    }
  }
  function finishCode(code){
    if(!code)return;
    const lang=code.className.replace('language-','');
    if(lang==='mermaid')diagram(code.parentElement,code.textContent);
    else if(lang&&hljs.getLanguage(lang)&&code.textContent.length<60000)hljs.highlightElement(code);
  }
  function decorate(body,deferCode=false){
    for(const img of body.querySelectorAll('img[data-src]'))img.replaceWith(image(img.dataset.src,img.alt));
    for(const a of body.querySelectorAll('a[data-path]')){
      const target=a.dataset.path;
      if(!/#diff=/i.test(target)&&/\.html?([?#:].*)?$/i.test(target))a.after(button(viText("Preview"),()=>send('preview',{target,html:true})));
    }
    for(const code of body.querySelectorAll('pre > code')){
      const pre=code.parentElement,lang=code.className.replace('language-','');
      const bar=node('div','tools',lang||viText("Code"));
      bar.append(button(viText("Copy"),b=>{send('copy',{text:code.textContent});b.textContent=viText("Copied");setTimeout(()=>b.textContent=viText("Copy"),1500)}));
      if(/^html?$/i.test(lang)){
        const browser=button(viText("Browser"),()=>send('html',{html:cleanHtml(code.textContent)}));
        browser.dataset.browser='snippet';
        browser.title=viText("Open static HTML in your default browser");
        bar.append(button(viText("Preview HTML"),()=>html(code.textContent)),browser);
      }
      pre.before(bar);
      if(!deferCode)finishCode(code);
    }
    renderMathInElement(body,{throwOnError:false,trust:false,maxExpand:500,maxSize:20});
  }
  function forms(list,key){
    if(requests.dataset.key!==String(key||'')){
      requests.dataset.key=String(key||'');
      requests.replaceChildren();
    }
    const existing=new Map([...requests.querySelectorAll('form[data-id]')].map(f=>[f.dataset.id,f]));
    const wanted=new Set(list.map(x=>String(x.id)));
    for(const [id,form] of existing)if(!wanted.has(id))form.remove();
    for(const {questions,id} of list){
      const keyId=String(id);
      if(existing.has(keyId))continue;
      const form=document.createElement('form'),fields=new Map();
      form.dataset.id=keyId;
      for(const q of questions){
        const prompt=node('label','',q.question),field=document.createElement('input');
        field.type=q.isSecret?'password':'text';field.autocomplete='off';field.required=true;
        fields.set(q.id,field);form.append(prompt);
        const opts=q.options||[];
        if(opts.length){
          const group=node('div','formChoices','');
          for(const opt of opts){
            const btn=button(opt.label,()=>{field.value=opt.label;field.focus()});
            btn.className='choice';btn.title=opt.description||'';group.append(btn);
          }
          form.append(group);
        }
        prompt.htmlFor=field.id='question-'+(++serial);form.append(field);
      }
      const actions=node('div','formActions','');
      const submit=node('button','primary',viText("Submit answer"));submit.type='submit';
      const skip=button(viText("Skip"),()=>send('answer',{id,cancel:true}));skip.className='ghost';
      actions.append(submit,skip);form.append(actions);
      form.onsubmit=e=>{e.preventDefault();send('answer',{id,values:Object.fromEntries([...fields].map(([k,f])=>[k,f.value]))})};
      requests.append(form);
    }
  }
  // Keep the same fields while the assistant streams. A completed turn must
  // require a fresh submit, never promote a stale steer to a new user turn.
  const drafts=new Map(),answered=new Set();
  // An acknowledgement can race the final snapshot or a delayed stream update.
  // Retain only identifiers, never a second copy of the answer.
  function rememberAnswer(token){
    drafts.delete(token);answered.add(token);
    if(answered.size>512)answered.delete(answered.values().next().value);
  }
  function promptRows(root,list,key,turn,rowId,interactive){
    const live=rowId==='pending';
    const existing=new Map([...root.children].filter(el=>el.dataset.prompt).map(el=>[el.dataset.prompt,el]));
    for(const {id,questions,values} of list||[]){
      const token=JSON.stringify([key,id]);
      if(values)rememberAnswer(token);
      if(!values&&answered.has(token)){
        if(existing.get(token)?.querySelector('.givenAnswer'))existing.delete(token);
        continue;
      }
      const stamp=JSON.stringify([rowId,turn,interactive,values,questions]);
      const prev=existing.get(token);existing.delete(token);
      if(prev?.stamp===stamp)continue;
      const install=(previous,element)=>{
        element.stamp=stamp;element.dataset.prompt=token;
        if(previous)previous.replaceWith(element);else root.append(element);
      };
      const editable=interactive&&!values;
      let summary;
      if(!live||values){
        // Once a turn ends, no input survives on the answer. Only an explicit
        // action on the most recent completed turn may start a follow-up.
        summary=node('details','questionSummary','');
        summary.append(node('summary','',values?viText("Answered · ")+questions.length+viText(" questions"):viText("Questions · ")+questions.length+viText(" questions")));
        questions.forEach((q,i)=>{
          summary.append(node('div','questionTitle',q.title));
          if(values)summary.append(node('div','givenAnswer',values[i]));
        });
        if(editable){
          const resume=button(viText("Add an answer"),()=>{
            const form=makeForm();
            install(summary,form);
            form.querySelector('input')?.focus();
          });
          resume.className='resumeQuestion';summary.append(resume);
        }
        install(prev,summary);
        continue;
      }
      install(prev,makeForm());
      function makeForm(){
        const box=node('form','asyncQuestion','');
        const saved=drafts.get(token)||[],fields=[];
        for(const [index,q] of questions.entries()){
          const label=node('label','questionTitle',q.title);box.append(label);
          const field=document.createElement('input');
          fields.push(field);field.required=true;field.autocomplete='off';
          field.id=label.htmlFor='async-question-'+(++serial);
          field.placeholder=q.options?.length?viText("Choose an option above or type an answer"):viText("Type an answer");
          field.value=saved[index]||'';
          const group=node('div','formChoices','');
          const change=()=>{
            for(const b of group.children)b.setAttribute('aria-pressed',String(b.textContent===field.value));
            if(fields.length===questions.length)submit.disabled=fields.some(f=>!f.value.trim());
            saved[index]=field.value;drafts.set(token,saved);
            if(drafts.size>100)drafts.delete(drafts.keys().next().value);
          };
          for(const option of q.options||[]){
            const b=button(option,()=>{field.value=option;change();field.focus()});
            b.className='choice';b.setAttribute('aria-pressed',String(field.value===option));group.append(b);
          }
          if(group.childElementCount)box.append(group);
          field.oninput=change;box.append(field);
        }
        const submit=node('button','primary',live?viText("Submit answer"):viText("Send and continue"));
        submit.type='submit';submit.disabled=fields.some(f=>!f.value.trim());
        const actions=node('div','formActions','');
        actions.append(submit,node('span','meta',live?viText("Answer current task"):viText("This turn ended. A new turn will start.")));
        if(!live){
          const cancel=button(viText("Collapse"),()=>{
            box.replaceWith(summary);
            summary.querySelector('summary').focus();
          });
          cancel.className='ghost cancelQuestion';actions.append(cancel);
        }
        box.append(actions);
        box.onsubmit=e=>{
          e.preventDefault();if(submit.disabled||fields.some(f=>!f.value.trim()))return;
          submit.disabled=true;
          send('asyncAnswer',{id,rowId,turn,values:fields.map(f=>f.value)});
        };
        return box;
      }
    }
    for(const el of existing.values())el.remove();
  }
  function answerResult(key,id,accepted){
    const token=JSON.stringify([key,id]);
    if(accepted)rememberAnswer(token);
    for(const el of document.querySelectorAll('[data-prompt]')){
      if(el.dataset.prompt!==token)continue;
      if(accepted){
        if(!el.querySelector('.givenAnswer'))el.remove();
      }else if(el.matches('form.asyncQuestion')){
        const submit=el.querySelector('button[type=submit]');
        submit.disabled=[...el.querySelectorAll('input')].some(f=>!f.value.trim());
      }
    }
  }
  return {preview,draftImage,activity,decorate,finishCode,forms,promptRows,answerResult};
}
