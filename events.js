'use strict';
const {viText}=require('./localization');
const questions=require('./questions');
// Only pass output intended for a user to the view. Do not expose internal prompts or reasoning.
function activity(i){
  const base={id:i.id,type:i.type,status:i.status};
  switch(i.type){
    case 'agentMessage':
      if(i.phase!=='commentary')return;
      return {...base,label:viText("Progress"),body:i.text};
    case 'commandExecution':return {...base,label:viText("Terminal"),command:i.command,actions:i.commandActions,body:[i.cwd,i.command,i.aggregatedOutput,
      i.exitCode!=null?viText("Exit code ")+i.exitCode:''].filter(Boolean).join('\n')};
    case 'fileChange':return {...base,label:viText("File changes"),files:i.changes,body:i.output};
    case 'plan':return {...base,label:viText("Plan"),body:i.text};
    case 'webSearch':return {...base,label:viText("Search"),body:i.query||i.action};
    case 'mcpToolCall':return {...base,label:i.server+' · '+i.tool,body:i.error||i.result||i.arguments};
    case 'dynamicToolCall':return {...base,label:i.tool,body:i.contentItems||i.arguments};
    case 'functionCallOutput':return {...base,label:i.name,body:i.output};
    case 'imageGeneration':return {...base,label:viText("Generate image"),image:i.result,body:i.fileId||i.revisedPrompt};
    case 'imageView':return {...base,label:viText("View image"),path:i.path};
    case 'subAgentActivity':return {...base,label:viText("Subtask"),body:i.kind};
    case 'collabAgentToolCall':return {...base,label:i.tool,body:i.agentsStates};
    case 'enteredReviewMode':case 'exitedReviewMode':return {...base,label:viText("Review"),body:i.review};
    case 'contextCompaction':return {...base,label:viText("Context compacted")};
  }
}
function stripOptions(text,questions){
  let value=String(text||'');
  for(const q of questions||[]){
    const opts=(q.options||[]).map(o=>typeof o==='string'?o:o?.label).filter(Boolean).map(s=>s.trim());
    if(!opts.length)continue;
    const lines=value.trimEnd().split('\n');
    if(lines.length<opts.length)continue;
    const start=lines.length-opts.length;
    if(opts.every((opt,i)=>{
      const raw=lines[start+i].trim();
      return /^[-*]\s+/.test(raw)&&raw.replace(/^[-*]\s+/,'').trim()===opt;
    })){
      value=lines.slice(0,start).join('\n').trimEnd();
    }
  }
  return value;
}
function output(items,replies=[]){
  const messages=items.filter(m=>m.type==='agentMessage'&&m.phase!=='commentary'&&!questions.isPrompt(m));
  const row={prompts:questions.prompts(items),text:messages.map(m=>stripOptions(m.text,m.questions)).filter(Boolean).join('\n\n'),
    questions:messages.flatMap(m=>m.questions||[]),
    activity:items.map(activity).filter(Boolean)};
  questions.applyAnswers(row,replies);
  return row;
}
function answer(turn){
  const items=turn.items||[];
  const parts=items.filter(i=>i.type==='userMessage').flatMap(i=>i.content||[])
    .filter(i=>i.type==='text').map(i=>i.text);
  const replies=parts.flatMap(x=>questions.parse(x)||[]);
  const data=output(items,replies);
  const question=parts.map(x=>{
    const values=questions.parse(x);
    return values?values.filter(a=>!data.prompts.some(p=>p.id===a.id)).map(a=>a.answer).join('\n'):x;
  }).join('\n').trim();
  if(turn.status==='inProgress'||(!question&&!data.text&&!data.activity.length&&!data.questions.length&&!data.prompts.length))return;
  return {id:turn.id,durationMs:turn.durationMs,...require('./attachments').unpack(question),...data,notice:turn.status==='failed'?viText("Generation failed · ")+(turn.error?.message||viText("Try again")):turn.status==='interrupted'?viText("Generation stopped"):''};
}
function accumulate(map,method,d){
  if(method==='item/started'||method==='item/completed'){
    const i=d.item;
    if(!i||['reasoning','userMessage','hookPrompt'].includes(i.type))return false;
    const old=map.get(i.id);
    const merged={...old,...i};
    // A final snapshot replaces deltas only if it actually contains output.
    if(method==='item/completed'&&old?.type===i.type){
      const field={agentMessage:'text',commandExecution:'aggregatedOutput',fileChange:'output',plan:'text'}[i.type];
      if(field&&old[field]&&(i[field]==null||i[field]===''))merged[field]=old[field];
    }
    map.set(i.id,merged);
    return true;
  }
  if(method==='turn/plan/updated'){
    const steps=Array.isArray(d.plan)?d.plan.map(p=>p.status+' · '+p.step):[];
    map.set('plan',{type:'plan',id:'plan',text:[d.explanation,...steps].filter(Boolean).join('\n')});
    return true;
  }
  if(method==='turn/diff/updated'){
    map.set('diff',{type:'fileChange',id:'diff',output:d.diff});return true;
  }
  const actions={'item/agentMessage/delta':['agentMessage','text'],'item/plan/delta':['plan','text'],
    'item/commandExecution/outputDelta':['commandExecution','aggregatedOutput'],'item/fileChange/outputDelta':['fileChange','output']};
  if(!Object.hasOwn(actions,method)||!d.itemId||typeof d.delta!=='string')return false;
  const [type,field]=actions[method];
  const i=map.get(d.itemId)||{id:d.itemId,type};
  i[field]=(i[field]||'')+d.delta;map.set(i.id,i);return true;
}
module.exports={answer,output,accumulate};
