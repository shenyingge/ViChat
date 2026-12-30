'use strict';
const {viText}=require('./localization');
const providers=require('./src/providers');
const {accumulate,output}=require('./events');

async function codex({cwd,model,effort,serviceTier,prompt,access,onText},signal){
  const {sandbox,approvalPolicy,sandboxPolicy}=require('./settings').modes[access];
  const items=new Map();
  let id,finish,nextFrame=0;
  const done=new Promise(resolve=>{finish=resolve});
  const client=providers.reader((method,data)=>{
    if(method==='disconnected')return finish({error:{message:viText("Codex disconnected")}});
    if(!id||data.threadId!==id)return;
    if(method==='turn/completed')return finish(data.turn);
    if(method==='item/agentMessage/delta'||data.item?.type==='agentMessage'){
      accumulate(items,method,data);
      // Bound full-message reconstruction even for very small token deltas.
      if(onText&&!signal.aborted&&Date.now()>=nextFrame){
        const text=output([...items.values()]).text;
        if(text){nextFrame=Date.now()+50;onText(text)}
      }
    }
  });
  return providers.withResource(signal,client,async()=>{
    const info=await client.call('thread/start',{cwd,model,ephemeral:true,approvalPolicy,sandbox});
    signal.throwIfAborted();
    id=info.thread?.id;
    if(!id||info.sandbox?.type!==sandboxPolicy.type||info.approvalPolicy!==approvalPolicy)throw Error(viText("Could not verify Codex permissions."));
    await client.send(id,prompt,{model,effort,serviceTier,access});
    const turn=await done;
    signal.throwIfAborted();
    if(turn.status!=='completed')throw Error(turn.error?.message||viText("Codex did not finish the analysis."));
    for(const item of turn.items||[])if(item.type==='agentMessage')accumulate(items,'item/completed',{item});
    return output([...items.values()]).text;
  },()=>finish({}));
}

async function acp({provider,cwd,model,modelOptions,prompt,trust,access,onText},signal){
  const full=access==='full';
  const mode=provider==='cursor'?(full?'agent':'ask'):(full?'auto':'plan');
  // The user opted in for this request only. Never create a persistent CLI rule.
  const approve=async (_,p)=>full&&!signal.aborted&&p.options?.some(x=>x.kind==='allow_once')?'allow_once':false;
  const chat=providers.session(provider,{cwd,model,modelOptions},{approve,trust,
    draw:(state,kind)=>{if(kind==='stream'&&!signal.aborted&&state.pending?.text)onText?.(state.pending.text)}
  });
  return providers.withResource(signal,chat,async()=>{
    await chat.connectWithTrust();
    signal.throwIfAborted();
    const option=chat.cliOptions.find(x=>x.category==='mode');
    if(option&&chat.choice(option.id,mode))await chat.configure(option,mode,false);
    if(chat.cliOptions.find(x=>x.category==='mode')?.currentValue!==mode)throw Error(viText("The CLI did not confirm the requested mode."));
    signal.throwIfAborted();
    // ACP agents can reject or reset a preference when the mode changes.
    // Never send the question with a silently substituted model.
    if(model&&chat.model!==model)throw Error(viText("The selected model is unavailable. Choose another model."));
    for(const [id,value] of Object.entries(modelOptions||{})){
      const o=chat.cliOptions.find(x=>x.id===id&&x.category!=='mode');
      if(!o||o.currentValue!==value)throw Error(viText("The CLI did not confirm the model settings. Select them again or restore the defaults."));
    }
    await chat.send(prompt);
    const result=chat.entries.at(-1);
    if(result?.notice)throw Error(result.notice);
    return result?.text||'';
  });
}

async function analyze(options,signal){
  signal.throwIfAborted();
  if(!['full','read'].includes(options.access))throw Error(viText("Choose an access level first."));
  const text=await (providers.provider(options.provider).protocol==='app-server'?codex:acp)(options,signal);
  if(!text.trim())throw Error(viText("No answer received. Check the CLI login."));
  return text.trim();
}
module.exports={analyze};
