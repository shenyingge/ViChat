'use strict';
const {viText}=require('./localization');
const v=require('vscode');
const {window,workspace}=v;
const providers=require('./src/providers');
const names={codex:'Codex',cursor:'Cursor',antigravity:'Antigravity'};
const titles={provider:viText("Provider"),model:viText("Model"),effort:viText("Reasoning depth"),speed:viText("Speed"),access:viText("Permissions")};
const levels={none:viText("Off"),minimal:viText("Minimal"),low:viText("Low"),medium:viText("Medium"),high:viText("High"),xhigh:viText("Very high"),max:viText("Maximum"),ultra:viText("Extreme")};
const key=p=>'vichat.inline.preferences.v1.'+p;
// Resolve saved option IDs again after a display language change.
function selected(ctx,provider){
  const prefs={...ctx.globalState.get(key(provider))};
  const choices=prefs.modelOptions||{};
  const effort=prefs.effort??choices[prefs.effortOption]??choices.reasoning_effort??choices.thought_level??choices.effort??choices.reasoning;
  const speed=prefs.serviceTier??choices[prefs.speedOption]??choices.fast;
  if(Object.hasOwn(levels,effort))prefs.effortName=levels[effort];
  if(speed==='priority'||speed==='true')prefs.speedName=viText('Fast');
  if(speed==='default'||speed==='false')prefs.speedName=viText('Standard');
  return prefs;
}
const resolve=(name,current)=>name==='current'?current()?.remote||'codex':name;
function label(s){
  const p=s.prefs;
  const details=[names[s.provider],p.modelName||p.model||viText("Default model"),p.effortName||levels[p.effort],p.speedName,
    s.access==='full'?viText("Unrestricted"):viText("Restricted"),s.source.label];
  // Native comment-form actions have static titles. Select a matching
  // short title with thread-local context, never with a global context key.
  const tags=['provider-'+s.provider,'access-'+s.access];
  const effort=Object.keys(levels).find(k=>levels[k]===p.effortName);
  if(effort)tags.push('effort-'+effort);
  if(p.speedName===viText("Fast")||p.speedName===viText("Standard"))tags.push('speed-'+(p.speedName===viText("Fast")?'priority':'default'));
  s.thread.contextValue=':'+tags.join(':')+':';
  s.thread.label='ViChat · '+details.filter(Boolean).join(' · ');
}
async function catalog(s,trust,signal){
  const {provider,prefs,source:{cwd}}=s;
  if(provider==='codex'){
    return providers.withResource(signal,providers.reader(),async client=>{
      const state={cwd,client,modelMemory:{read:()=>({...prefs,tier:prefs.serviceTier})}};
      await require('./settings').preferences(state);
      const m=state.models.find(x=>x.id===state.model);
      return {models:state.models,model:state.model,tier:state.tier,effort:state.effort,efforts:m?.efforts||[],tiers:m?.tiers||[]};
    });
  }
  // Only discover model choices here. Never approve a tool call or send a prompt.
  const chat=providers.session(provider,{cwd,model:prefs.model,modelOptions:prefs.modelOptions},{trust});
  return providers.withResource(signal,chat,async()=>{
    await chat.connectWithTrust();
    return {model:chat.model,models:chat.models,options:chat.cliOptions.filter(x=>x.category!=='mode')};
  });
}
function row(id,label,description){return {id,label,description}}
function params(s,c,kind){
  const speed=kind==='speed',p=s.prefs;
  const title=speed?viText("Speed"):viText("Reasoning effort");
  if(s.provider==='codex'){
    const rows=speed?(c.tiers.length?[row('default',viText("Standard"),viText("Default speed and usage")),
      ...c.tiers.filter(x=>x.id!=='default').map(x=>row(x.id,x.id==='priority'?viText("Fast"):x.name||x.id,x.description))]:[])
      :c.efforts.map(x=>row(x,levels[x]||x));
    const active=speed?p.serviceTier||c.tier:p.effort||c.effort;
    return rows.length?[{kind,title,rows,active}]:[];
  }
  const options=c.options.filter(o=>speed?[o.id,o.category].includes('fast'):
    [o.id,o.category].some(x=>['thought_level','reasoning','reasoning_effort','effort','thinking'].includes(x)));
  return options.map(o=>({kind,option:o.id,title:options.length>1?o.name||o.id:title,
    active:o.currentValue,rows:o.options.map(x=>row(x.value,
      (speed?({true:viText("Fast"),false:viText("Standard")})[x.value]:levels[x.value])||x.name||x.value,x.description))}));
}
function groups(s,c){
  const result=[{kind:'provider',title:viText("Agent"),active:s.provider,rows:Object.entries(names).map(([id,label])=>row(id,label))}];
  if(c){
    result.push({kind:'model',title:viText("Model"),active:c.model,rows:c.models.map(m=>row(m.id,m.name))});
    if(!s.prefs.model||s.prefs.model===c.model)result.push(...params(s,c,'effort'),...params(s,c,'speed'));
    result.push({kind:'model',title:viText("Inline preferences"),rows:[
      row('',viText("Restore CLI defaults")),{...row('current',viText("Use sidebar agent")),kind:'provider'}
    ]});
  }
  return result;
}
async function quickPick(title,rows,active){
  if(!rows.length){void window.showInformationMessage(viText("No choices available for ")+title+'.');return}
  return window.showQuickPick(rows.map(r=>r.id===active?{...r,description:viText("✓ Current  ")+(r.description||'')}:r),
    {title:'ViChat · '+title,placeHolder:viText("Select to return to the question · Esc to cancel"),matchOnDescription:true});
}
async function choose(ctx,s,kind,current,trust,alive,pick=quickPick){
  const config=workspace.getConfiguration('vichat');
  if(kind==='options'){
    kind=(await pick(viText("Inline question settings"),Object.entries(titles).map(([id,label])=>row(id,label))))?.id;
    if(!kind||!alive())return;
  }
  if(kind==='provider'){
    const choice=await pick(viText("Provider"),[...Object.entries(names).map(([id,label])=>row(id,label)),row('current',viText("Follow sidebar"))],
      config.get('inlineProvider','codex'));
    if(!choice||!alive())return;
    const p=resolve(choice.id,current);
    if(!Object.hasOwn(names,p))return;
    await config.update('inlineProvider',choice.id,v.ConfigurationTarget.Global);
    if(!alive())return;
    Object.assign(s,{provider:p,prefs:selected(ctx,p),catalog:null});
  }else if(kind==='access'){
    const choice=await pick(viText("Access for this question"),[row('read',viText("Restricted"),viText("Read-only / Ask / Plan")),row('full',viText("Unrestricted"),viText("Allow file changes and commands"))],s.access);
    if(choice&&alive())s.access=choice.id;
  }else{
    if(!s.catalog){
      s.catalog=await window.withProgress({location:v.ProgressLocation.Notification,cancellable:true,title:names[s.provider]+viText(" · Loading model options")},
        async(_,token)=>{
          const ctl=new AbortController();
          const stop=()=>ctl.abort();
          const sub=token.onCancellationRequested(stop);
          const timer=setTimeout(stop,20000);
          s.cancelCatalog=stop;
          try{
            const c=await catalog(s,trust,ctl.signal);
            ctl.signal.throwIfAborted();
            return c;
          }catch(e){if(token.isCancellationRequested)return;throw e}
          finally{clearTimeout(timer);sub.dispose();s.cancelCatalog=null}
        });
    }
    const c=s.catalog;
    if(!c||!alive())return;
    let next={...s.prefs};
    if(kind==='model'){
      const choice=await pick(viText("Model"),[row('',viText("Restore CLI defaults"),viText("Clear inline preferences for this agent")),...c.models.map(m=>row(m.id,m.name,m.id===m.name?undefined:m.id))],c.model);
      if(!choice||!alive())return;
      if(choice.id&&choice.id===next.model)return;
      next=choice.id?{model:choice.id,modelName:choice.label}:{};
      s.catalog=null;
    }else{
      if(next.model&&c.model!==next.model)throw Error(viText("Model unavailable. Select another model first."));
      next.model=c.model;
      next.modelName=c.models.find(x=>x.id===c.model)?.name;
      const options=params(s,c,kind);
      let group=options[0];
      if(options.length>1){
        const choice=await pick(titles[kind],options.map(o=>row(o.option,o.title)));
        if(!choice||!alive())return;
        group=options.find(o=>o.option===choice.id);
      }
      const choice=await pick(titles[kind],group?.rows||[],group?.active);
      if(!choice||!alive()||!group)return;
      if(s.provider==='codex')next[kind==='speed'?'serviceTier':'effort']=choice.id;
      else{
        next[kind+'Option']=group.option;
        next.modelOptions={...next.modelOptions,[group.option]:choice.id};
        s.catalog=null;
      }
      next[kind+'Name']=choice.label;
    }
    await ctx.globalState.update(key(s.provider),next);
    if(!alive())return;
    s.prefs=next;
  }
  if(alive()&&!s.inset)label(s);
}
module.exports={names,titles,selected,resolve,label,choose,catalog,groups};
