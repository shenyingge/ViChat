'use strict';
const {viText}=require('./localization');
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const fs=require('node:fs');
const cli=require('./cli-paths');

const {shutdown}=require('./src/providers/shutdown');
const {Requests,diagnostic}=require('./src/providers/requests');
class LocalReader {
  #proc;
  #ready;
  #pending=new Requests();
  #writers=new Map();
  #starting=new Set();
  #workerId=0;
  #isolated=false;
  constructor(notify=()=>{},binary){
    this.notify=notify;
    this.binary=binary;
    this.attached=new Set();
  }
  close(){
    this.attached.clear();
    const workers=[...this.#starting,...this.#writers.values()];
    this.#starting.clear();this.#writers.clear();
    for(const worker of workers)worker.close();
    this.#disconnect();
  }
  // A reader process owns its pending requests, not the active turn processes.
  #disconnect(){
    const child=this.#proc;
    this.#proc=undefined;
    this.#ready=undefined;
    this.#pending.failAll(new Error(viText("Codex disconnected. Check the CLI and the conversation history.")));
    if(child){
      shutdown(child);
      this.notify('disconnected',{});
    }
  }
  // A thread can remain loaded (and locked for writing) after unsubscribe.
  // Give each live writer its own stdio connection. History, models and quota
  // stay on the shared reader, whose lifetime is the extension host's.
  async #openWriter(method,params){
    const prefix=String(++this.#workerId)+':';
    let id;
    const worker=new LocalReader((name,data)=>{
      if(name==='disconnected'){
        if(!id||this.#writers.get(id)!==worker)return;
        this.#writers.delete(id);this.attached.delete(id);
        this.notify(name,{threadId:id});return;
      }
      if(id&&this.#writers.get(id)!==worker)return;
      if(name==='serverRequest/resolved')data={...data,requestId:prefix+data.requestId};
      this.notify(name,data);
    },this.binary);
    worker.#isolated=true;
    if(this.ask)worker.ask=(p,n,reply)=>this.ask(p,prefix+n,reply);
    if(this.approve)worker.approve=(...args)=>this.approve(...args);
    this.#starting.add(worker);
    try{
      const info=await worker.call(method,params);
      id=info.thread?.id;
      if(!id||!this.#starting.has(worker)||!worker.#proc||this.#writers.has(id))
        throw Error(viText("Could not open a separate connection for this chat."));
      this.#writers.set(id,worker);
      return info;
    }catch(error){worker.close();throw error}
    finally{this.#starting.delete(worker)}
  }
  async call(method,params){
    if(!this.#isolated){
      if(['thread/start','thread/resume','thread/fork'].includes(method))return this.#openWriter(method,params);
      const writer=this.#writers.get(params?.threadId);
      if(writer)return writer.call(method,params);
      if(method.startsWith('turn/')||method==='thread/revert')throw Error(viText("The writer was released. Send the message again."));
    }
    if(!this.#proc){
      const binary=this.binary||cli.executable('codex');
      const child=this.#proc=spawn(binary,['app-server','--listen','stdio://'],{
        cwd:require('node:os').homedir(),env:cli.environment(binary),stdio:['pipe','pipe','ignore']
      });
      const stop=()=>{if(child===this.#proc)this.#disconnect()};
      child.on('error',stop);child.on('close',stop);child.stdin.on('error',stop);
      const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
      lines.on('error',stop);
      lines.on('close',stop);
      lines.on('line',line=>{
        let m;
        try{m=JSON.parse(line)}catch{return}
        if(this.#proc!==child||!m||typeof m!=='object')return;
        if(m.method){
          if(m.id!=null){
            const reply=payload=>{
              if(child===this.#proc&&child.stdin.writable)child.stdin.write(JSON.stringify({id:m.id,...payload})+'\n');
            };
            if(m.method==='item/tool/requestUserInput'&&this.ask){
              this.ask(m.params,m.id,reply);
            }else if(['item/commandExecution/requestApproval','item/fileChange/requestApproval','item/permissions/requestApproval'].includes(m.method)&&this.approve){
              Promise.resolve().then(()=>this.approve(m.method,m.params,reply)).catch(()=>reply({error:{code:-32603,message:'Approval failed'}}));
            }else reply({error:{code:-32601,message:'Unsupported in vichat'}});
          }else this.notify(m.method,m.params||{});
          return;
        }
        const request=this.#pending.take(m.id);
        if(!request)return;
        if(m.error){
          const conflict=request.method==='thread/resume'&&/already has an active writer/i.test(m.error.message||'');
          const error=new Error(conflict?viText("This chat is open for writing in another Codex window."):methodLabel(request.method,m.error));
          error.code=conflict?'WRITER_BUSY':'RPC_REJECTED';
          request.reject(error);
        }
        else request.resolve(m.result);
      });
      this.#ready=this.#request('initialize',{capabilities:{experimentalApi:true},clientInfo:{name:'local_codex_keys',version:require('./package.json').version}})
        .then(()=>{if(this.#proc===child&&child.stdin.writable)child.stdin.write('{"method":"initialized","params":{}}\n')})
        .catch(e=>{
          if(this.#proc===child)this.#disconnect();
          throw e;
        });
    }
    const processAtStart=this.#proc;
    await this.#ready;
    if(!this.#proc||this.#proc!==processAtStart)throw Error(viText('The Codex connection closed during initialization.'));
    return this.#request(method,params);
  }
  #request(method,params){
    if(!this.#proc?.stdin.writable)return Promise.reject(new Error(viText("Codex connection closed")));
    return this.#pending.send(method,id=>{
      this.#proc.stdin.write(JSON.stringify({id,method,params})+'\n');
    },()=>new Error(method+viText(" timed out. Refresh to check the result first.")));
  }
  list(cursor,searchTerm){return this.call('thread/list',{limit:50,searchTerm,sortKey:'updated_at',cursor})}
  async read(threadId){return (await this.call('thread/read',{threadId})).thread}
  turns(threadId,cursor){return this.call('thread/turns/list',{threadId,cursor,limit:6,itemsView:'full',sortDirection:'desc'})}
  async fork(id,cwd,model){
    if(!id||!require('node:path').isAbsolute(cwd||''))throw Error(viText("The source chat or project folder could not be identified."));
    const info=await this.call('thread/fork',{threadId:id,cwd,model,excludeTurns:true,approvalPolicy:'never',sandbox:'read-only'});
    const t=info.thread;
    const real=p=>fs.promises.realpath(p).catch(()=>null);
    const [expected,infoCwd,threadCwd]=await Promise.all([real(cwd),real(info.cwd),real(t?.cwd)]);
    if(!t?.id||t.id===id||t.forkedFromId!==id||!expected||infoCwd!==expected||threadCwd!==expected||
      info.sandbox?.type!=='readOnly'||info.approvalPolicy!=='never')
      {if(t?.id&&t.id!==id)this.release(t.id);throw Error(viText("Could not verify the copy, working folder or read-only access. Your original chat is unchanged."))}
    this.attached.add(t.id);
    return {...t,model:info.model,reasoningEffort:info.reasoningEffort};
  }
  release(id){
    const writer=this.#writers.get(id);
    this.attached.delete(id);
    if(!writer)return;
    this.#writers.delete(id);
    // EOF allows App Server to finish persisting the last turn. Never close
    // another thread's process or send it an interrupt.
    shutdown(writer.#proc,10000);
  }
  async resume(id,opts){
    // Only retry acquisition, never turn/start: the previous writer can take
    // a moment to shut down after its unsubscribe acknowledgement.
    for(const delay of [0,120,320]){
      if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
      try{return await this.call('thread/resume',{...opts,threadId:id,excludeTurns:true})}
      catch(e){if(e.code!=='WRITER_BUSY'||delay===320)throw e}
    }
  }
  async attach(id,cwd,model,projectId){
    if(!require('node:path').isAbsolute(cwd||'')||!(await fs.promises.stat(cwd).catch(()=>null))?.isDirectory())throw new Error(viText("The project folder is unavailable."));
    if(id&&this.attached.has(id))return id;
    const opts={cwd,model,approvalPolicy:'never',sandbox:'read-only'};
    const info=id?await this.resume(id,opts):
      await this.call('thread/start',{...opts,projectId,developerInstructions:'For code references, include the local file and a real line number using [label](/absolute/path#L42). Use absolute paths for cross-project references.'});
    const actual=info.thread.id;
    const real=p=>fs.promises.realpath(p).catch(()=>null);
    const [expected,infoCwd,threadCwd]=await Promise.all([real(cwd),real(info.cwd),real(info.thread?.cwd)]);
    if(!actual||(id&&actual!==id)||!expected||infoCwd!==expected||(info.thread?.cwd&&threadCwd!==expected)){this.release(actual);throw new Error(viText("The conversation or directory changed. Sending stopped."))}
    if(info.sandbox?.type!=='readOnly'||info.approvalPolicy!=='never'){this.release(actual);throw Error(viText('Codex did not confirm read-only access.'))}
    this.attached.add(actual);
    return actual;
  }
  send(threadId,text,{model,effort,serviceTier,files=[],access='read'}={}){
    const {approvalPolicy,sandboxPolicy}=require('./settings').modes[access];
    const params={threadId,model,effort,approvalPolicy,sandboxPolicy,
      input:require('./attachments').inputs(text,files)};
    if(serviceTier)params.serviceTier=serviceTier;
    return this.call('turn/start',params);
  }
  stop(threadId,turnId){return this.call('turn/interrupt',{threadId,turnId})}
}
function methodLabel(method,error){return method+' · '+diagnostic(error.message||error.code,220)}
module.exports={LocalReader};
