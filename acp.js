'use strict';
const {viText}=require('./localization');
const {spawn}=require('node:child_process'),cli=require('./cli-paths');
const {shutdown}=require('./src/providers/shutdown');
const {Requests,diagnostic}=require('./src/providers/requests');
const agents={
  cursor:{name:'Cursor',bin:'cursor-agent',login:'cursor-agent login'},
  antigravity:{name:'Antigravity',bin:'agy',login:'agy acp --login'}
};
function parseModels(data){
  const option=data.configOptions?.find(x=>x.category==='model'||x.id==='model');
  const flatten=xs=>(xs||[]).flatMap(o=>Array.isArray(o.options)?flatten(o.options):[o]);
  const rows=option?flatten(option.options):data.models?.availableModels||[];
  let current=option?.currentValue||data.models?.currentModelId;
  const models=rows.map(o=>({id:o.value||o.modelId,name:o.name||o.value||o.modelId,efforts:[],tiers:[]})).filter(x=>typeof x.id==='string'&&x.id);
  if(!models.length||current&&!models.some(m=>m.id===current))
    models.unshift({id:current||'@default',name:current||viText("Default model"),efforts:[],tiers:[]});
  return {configId:option?.id,models,current:current||models[0].id};
}
class Link{
  constructor(provider,cwd,approve,trust=false){
    this.trust=provider==='cursor'&&trust===true;
    this.provider=provider;this.spec=agents[provider];this.cwd=cwd;this.approve=approve;this.waiting=new Requests();
    this.update=()=>{};
  }
  start(){
    const bin=cli.executable(this.provider);
    const child=this.child=spawn(bin,this.trust?['--trust','acp']:['acp'],{cwd:this.cwd,stdio:['pipe','pipe','ignore'],shell:false,
      env:cli.environment(bin)});
    const fail=()=>this.close(Error(this.spec.name+viText(" CLI is unavailable. Check ")+this.spec.login));
    child.once('error',fail);child.once('close',fail);child.stdout.once('end',fail);child.stdout.once('error',fail);child.stdin.on('error',fail);
    let buf='';child.stdout.setEncoding('utf8');
    child.stdout.on('data',chunk=>{
      buf+=chunk;
      let end;
      while((end=buf.indexOf('\n'))>=0){
        const line=buf.slice(0,end);buf=buf.slice(end+1);
        let msg;try{msg=JSON.parse(line)}catch{continue}
        this.receive(msg).catch(fail);
      }
      if(buf.length>16*1024*1024)fail();
    });
  }
  write(data){if(!this.closed&&this.child?.stdin.writable)this.child.stdin.write(JSON.stringify({jsonrpc:'2.0',...data})+'\n')}
  request(method,params){
    if(this.closed)return Promise.reject(Error(viText("CLI disconnected. Reconnect to continue.")));
    if(!this.child)this.start();
    const timeout=method==='session/prompt'?null:()=>{
      const error=Error(this.spec.name+viText(" connection timed out. Check ")+this.spec.login);
      this.close(error);
      return error;
    };
    return this.waiting.send(method,id=>this.write({method,params,id}),timeout);
  }
  async receive(msg){
    if(!msg||this.closed)return;
    const {id,method,params}=msg;
    if(!method){
      const job=this.waiting.take(id);if(!job)return;
      if(!msg.error)return job.resolve(msg.result||{});
      const auth=msg.error.code===-32000||/unauth|login|sign.in|authenticat|credential/i.test(msg.error.message);
      const err=Error(this.spec.name+(auth?viText(" requires sign-in. Run ")+this.spec.login:' · '+diagnostic(msg.error.message||viText("Request failed"),320)));
      // Only session setup may prompt for trust. Never interpret model output as authorization.
      if(this.spec===agents.cursor&&['session/new','session/load'].includes(job.method)){
        const match=String(msg.error.message).match(/^(?:Invalid request: )?Workspace Trust Required: (.+?) is not trusted(?:\.|$)/i);
        if(match)err.untrustedPath=match[1];
      }
      err.code=msg.error.code;job.reject(err);return;
    }
    if(method==='session/update'){this.update(params);return}
    if(id==null)return;
    if(method==='session/request_permission'){
      const options=Array.isArray(params?.options)?params.options:[];
      let choice=false;
      if(options.some(x=>x?.kind==='allow_once'||x?.kind==='allow_always')){
        try{choice=await this.approve(params)}catch{choice=false}
      }
      const kind=choice===true?'allow_once':choice;
      const selected=['allow_once','allow_always'].includes(kind)&&options.find(x=>x?.kind===kind);
      const valid=selected&&typeof selected.optionId==='string'&&selected.optionId&&
        options.filter(x=>x?.optionId===selected.optionId).length===1;
      if(!valid)this.onDenied?.(params?.sessionId);
      this.write({id,result:{outcome:valid?{outcome:'selected',optionId:selected.optionId}:{outcome:'cancelled'}}});
      return;
    }
    this.write({id,error:{code:-32601,message:'Unsupported client method'}});
  }
  close(err=Error(viText("Connection closed"))){
    if(this.closed)return;
    this.closed=true;
    this.waiting.failAll(err);
    this.onClose?.();
    shutdown(this.child);
  }
}
module.exports={Link,parseModels,agents};
