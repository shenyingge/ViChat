'use strict';
const {viText}=require('./localization');
const {randomUUID}=require('node:crypto');
const {Conversation}=require('./conversation');
const {agents,Link,parseModels}=require('./acp');
const files=require('./attachments');
const cli=require('./cli-options');
const turns=require('./src/sessions/turn-info');
// ACP can include terminal output, secrets and reasoning. Retain only tool categories and states.
function tool(row,u){
  if(!row||!['tool_call','tool_call_update'].includes(u?.sessionUpdate)||typeof u.toolCallId!=='string')return false;
  const labels=new Map([['read',viText("Read files")],['search',viText("Search")],['edit',viText("Edit file")],['delete',viText("Delete file")],
    ['move',viText("Move file")],['execute',viText("Run command")],['fetch',viText("Visit website")],['think',viText("Analyze")],['switch_mode',viText("Switch mode")]]);
  let item=row.activity.find(i=>i.id===u.toolCallId);
  if(!item){
    item={id:u.toolCallId,type:'remoteTool',label:viText("Tool call"),status:'inProgress'};
    row.activity.push(item);
  }
  if(labels.has(u.kind))item.label=labels.get(u.kind);
  if(['failed','completed','pending','in_progress'].includes(u.status))
    item.status=u.status==='in_progress'?'inProgress':u.status;
  return true;
}
class RemoteChat extends Conversation {
  constructor(t,draw,save,approve,confirmTrust){
    super(null,t,undefined,draw);
    this.remote=t.provider;this.provider=t.provider;this.agentName=agents[t.provider].name;
    this.confirmTrust=confirmTrust;this.sid=t.sid;this.save=save;this.approve=approve;this.saved=cli.previous(t);
    this.restrictedMode=t.restrictedMode;
    this.turnInfo=turns.clean(t.turnInfo);
    this.access='read'; // Only the external CLI owns permissions. No Codex policy is sent.
  }
  notify(){}
  async load(){}
  close(){clearTimeout(this.frame);this.connected=false;this.link?.close()}
  record(){
    if(!this.id)return;
    this.save({id:this.id,sid:this.sid,provider:this.remote,cwd:this.cwd,projectId:this.projectId,name:this.label,model:this.model,modelOptions:cli.modelPreferences(this.cliOptions),restrictedMode:this.restrictedMode,turnInfo:this.turnInfo,updatedAt:this.updated});
  }
  async connect(){
    if(this.loadingModels)return this.loadingModels;
    if(this.connected&&!this.link.closed)return;
    this.picking=true;this.modelError=false;this.writerMessage=viText("Connecting to ")+this.agentName+' CLI…';
    this.changed(this);
    this.loadingModels=this.connectWithTrust().catch(e=>{
      this.link?.close();this.connected=false;this.modelError=true;
      this.writerMessage=e.message;
    }).finally(()=>{this.loadingModels=null;this.picking=false;this.changed(this)});
    return this.loadingModels;
  }
  async connectWithTrust(){
    // CLI notifications during model restoration can report a temporary mode.
    // Protect direct callers as well as the sidebar until restoration finishes.
    const picking=this.picking;
    this.picking=true;
    try{return await this.open()}
    catch(e){
      if(this.remote!=='cursor'||!e.untrustedPath||!this.confirmTrust)throw e;
      this.link.close();
      const directory=await this.confirmTrust(this,e.untrustedPath);
      if(!directory)throw Error(viText("Cursor does not trust this directory yet. Select Retry to confirm."));
      // Retry setup once in a fresh process. Never replay a user turn.
      return await this.open(directory);
    }finally{this.picking=picking}
  }
  async open(trustedDirectory){
    const cwd=trustedDirectory||this.cwd;
    this.modeKey=this.modeMemory?.key(this);
    if(!this.link||this.link.closed)this.link=new Link(this.remote,cwd,async params=>{
      const p=this.pending;
      if(!p||p.stopRequested||params.sessionId!==this.sid)return false;
      p.progress.approvals++;this.pulse(p,viText("Awaiting confirmation"));
      try{
        const choice=await this.approve(this,params);
        return this.pending===p&&!p.stopRequested&&this.link===link?choice:false;
      }
      finally{p.progress.approvals--;if(this.pending===p&&!p.stopRequested)this.pulse(p,viText("Processing"))}
    },!!trustedDirectory);
    const link=this.link;
    link.onDenied=sessionId=>{
      if(this.link===link&&this.pending&&sessionId===this.sid)this.pending.permissionDenied=true;
    };
    link.onClose=()=>{
      if(this.link!==link||!this.connected)return;
      this.connected=false;
      this.modelError=true;
      this.writerMessage=viText("Disconnected. Select Retry.");
      if(!this.pending&&!this.loadingModels)this.changed(this);
    };
    const welcome=await link.request('initialize',{protocolVersion:1,clientInfo:{name:'vichat',version:require('./package.json').version},clientCapabilities:this.remote==='cursor'?{_meta:{parameterizedModelPicker:true}}:{}});
    if(welcome.protocolVersion!==1)throw Error(viText("CLI does not support ACP v1. Update the CLI."));
    this.image=!!welcome.agentCapabilities?.promptCapabilities?.image;
    const args={cwd,mcpServers:[]},history=[];
    let row,planPrefix=false;
    function appendUser(text,start=false){
      if(start||!row||row.text||row.activity.length){
        row={id:randomUUID(),question:'',text:'',activity:[]};
        history.push(row);
      }
      row.question+=text;
    }
    function flushCommand(){
      if(planPrefix)appendUser('/plan');
      planPrefix=false;
    }
    link.update=m=>{
      if(!this.sid||m.sessionId!==this.sid)return;
      const u=m.update;
      if(u?.sessionUpdate==='user_message_chunk'&&u.content?.type==='text'){
        const text=u.content.text;
        // Antigravity emits a separate Plan command and a space-prefixed
        // prompt, even if the previous turn ended before its first reply.
        if(planPrefix&&text.startsWith(' ')){
          planPrefix=false;
          if(row&&!row.text&&!row.activity.length)row.notice=viText("No reply recorded");
          appendUser(text.slice(1),true);
        }else{
          flushCommand();
          if(this.remote==='antigravity'&&text==='/plan')planPrefix=true;
          else appendUser(text);
        }
        return;
      }
      flushCommand();
      if(tool(row,u)||u?.content?.type!=='text')return;
      if(u.sessionUpdate==='agent_message_chunk'&&row)row.text+=u.content.text;
    };
    let result;
    if(this.sid){
      if(!welcome.agentCapabilities?.loadSession)throw Error(viText("This CLI cannot resume previous sessions. Start a new chat."));
      result=await link.request('session/load',{...args,sessionId:this.sid});
      flushCommand();
      if(history.length)this.entries=history.map((x,index)=>{
        const entry={...x,...files.unpack(x.question)};
        const info=turns.lookup(this.turnInfo,this.id,index,entry);
        if(info){
          entry.durationMs=info.ms;
          if(info.modelName)entry.modelName=info.modelName;
          if(info.status==='stopped')entry.notice=viText("Generation stopped");
          if(info.status==='denied')entry.notice=viText("Permission declined. The requested action was not approved.");
        }
        return entry;
      });
    }else{
      result=await link.request('session/new',args);
      if(!result.sessionId)throw Error(viText("The CLI did not return a valid session."));
      this.sid=result.sessionId;
    }
    link.update=m=>this.update(m);
    this.setCatalog(result);
    this.connected=true;this.writerMessage='';
    const {id,values}=this.saved;
    if(id&&this.models.some(x=>x.id===id)){
      try{
        await this.pick(id,false);
        if(this.model===id)for(const [key,value] of Object.entries(values)){
          const o=this.choice(key,value);
          if(o&&o.category!=='mode')await this.configure(o,value,false);
        }
      }catch(e){this.writerMessage=viText("Some model settings could not be restored. Check your selection.")+e.message}
    }
    // An explicitly saved directory preference is separate from CLI notifications.
    // A restricted conversation must never be silently upgraded on resume.
    const mode=this.cliOptions.find(x=>x.category==='mode');
    const desired=this.isRestricted(this.restrictedMode)?this.restrictedMode:this.modeMemory?.read(this);
    if(desired&&mode?.currentValue!==desired){
      const option=mode&&this.choice(mode.id,desired);
      if(option)await this.configure(option,desired,false);
      if(this.cliOptions.find(x=>x.category==='mode')?.currentValue!==desired)
        throw Error(viText("Could not restore the previous mode. Connection stopped. Check CLI settings or start a new chat."));
    }
    this.rememberOptions();
  }
  isRestricted(mode){
    return this.remote==='cursor'?['ask','plan'].includes(mode):['default','plan'].includes(mode);
  }
  rememberOptions(){
    const mode=this.cliOptions.find(x=>x.category==='mode')?.currentValue;
    this.restrictedMode=this.isRestricted(mode)?mode:undefined;
    this.saved={id:this.model,values:cli.modelPreferences(this.cliOptions)};
  }
  setCatalog(data){
    if(!this.models||data.models||data.configOptions?.some(x=>x.category==='model'||x.id==='model')){
      const c=parseModels(data);
      this.models=c.models;this.model=c.current;this.configId=c.configId;
    }
    this.cliOptions=cli.options(data);
  }
  async pick(id,persist=true){
    if(!this.models?.some(x=>x.id===id)||id===this.model)return;
    const params={sessionId:this.sid};
    const res=this.configId?await this.link.request('session/set_config_option',{...params,configId:this.configId,value:id})
      :await this.link.request('session/set_model',{...params,modelId:id});
    if(res.configOptions?.some(x=>x.id===this.configId))this.setCatalog(res);
    else if(!this.configId)this.model=id;
    if(this.model!==id)throw Error(viText("The CLI did not confirm the selected model. Check the model picker."));
    if(persist){this.rememberOptions();this.record()}
  }
  choice(key,value){
    return this.cliOptions?.find(x=>x.id===key&&x.currentValue!==value&&x.options.some(y=>y.value===value));
  }
  async configure(o,value,persist=true){
    if(!o||this.choice(o.id,value)!==o)return;
    const sessionId=this.sid;
    const res=o.legacy?await this.link.request('session/set_mode',{sessionId,modeId:value})
      :await this.link.request('session/set_config_option',{sessionId,configId:o.id,value});
    if(res.configOptions)this.setCatalog(res);
    else if(o.legacy)o.currentValue=value;
    if(o.category==='mode'&&this.cliOptions.find(x=>x.category==='mode')?.currentValue!==value)
      throw Error(viText("CLI did not confirm the mode. Setting not saved."));
    if(this.cliOptions.find(x=>x.id===o.id)?.currentValue!==value)
      throw Error(viText("CLI did not confirm this setting. Try again."));
    if(persist){this.rememberOptions();this.record()}
  }
  update(m){
    if(m.sessionId!==this.sid)return;
    const u=m.update,p=this.pending;
    if(u?.sessionUpdate==='config_option_update'&&Array.isArray(u.configOptions)){
      this.setCatalog(u);
      if(!this.picking){this.rememberOptions();this.record()}
      this.changed(this);return;
    }
    if(u?.sessionUpdate==='current_mode_update'){
      const mode=this.cliOptions?.find(x=>x.category==='mode');
      if(mode?.options.some(x=>x.value===u.currentModeId)){
        mode.currentValue=u.currentModeId;
        if(!this.picking){this.rememberOptions();this.record()}
        this.changed(this);
      }
      return;
    }
    if(!p||p.stopRequested||!u)return;
    if(tool(p,u)){
      const last=p.activity.findLast(x=>x.status==='inProgress'||x.status==='pending');
      this.pulse(p,last?viText("Working on ")+last.label:viText("Processing"));
    }else if(u.sessionUpdate==='agent_message_chunk'&&u.content?.type==='text'){
      p.text+=u.content.text;this.pulse(p,viText("Replying"));
    }else if(u.sessionUpdate==='agent_thought_chunk'||u.sessionUpdate==='plan'){
      this.pulse(p,viText("Analyzing"));
    }
  }
  pulse(p,phase){
    p.progress.phase=phase;p.progress.last=Date.now();
    if(!this.frame)this.frame=setTimeout(()=>{
      this.frame=undefined;if(this.pending===p)this.changed(this,'stream');
    },48);
  }
  async applyNextOptions(p){
    if(!p.nextModel&&!p.nextOptions?.size)return;
    this.picking=true;
    try{
      if(!this.connected||this.link.closed)throw Error(viText("Disconnected. Select Retry."));
      if(p.nextModel){
        await this.pick(p.nextModel);
        if(this.model!==p.nextModel)throw Error(viText("The CLI did not confirm the selected model. Check the model picker."));
      }
      for(const [id,value] of p.nextOptions||[]){
        const option=this.cliOptions?.find(x=>x.id===id&&x.category!=='mode');
        if(!option?.options.some(x=>x.value===value))throw Error(viText("CLI did not confirm this setting. Try again."));
        if(option.currentValue!==value)await this.configure(option,value);
      }
      // Some clients return a full catalog and reset earlier choices on
      // each config update. Confirm the final combination before draining.
      if((p.nextModel&&this.model!==p.nextModel)||[...(p.nextOptions||[])].some(([id,value])=>
        !this.cliOptions?.some(x=>x.category!=='mode'&&x.id===id&&x.currentValue===value)))
        throw Error(viText("CLI did not confirm this setting. Try again."));
      this.modelMemory?.rememberSelection(this);
    }finally{this.picking=false}
  }
  async send(question,queued=false){
    if(this.pending||this.picking)throw Error(viText("CLI is busy."));
    if(!queued)this.draft=question;
    if(!this.connected||this.link.closed){
      this.modelError=true;this.writerMessage=viText("Disconnected. Select Retry.");
      this.changed(this,'failed');throw Error(this.writerMessage);
    }
    if(this.files.some(f=>f.url)&&!this.image)throw Error(this.agentName+viText(" does not advertise image support. Remove images before sending."));
    this.writerMessage='';
    const attachments=this.files.slice(),start=Date.now();
    const prompt=files.inputs(question,attachments).map(x=>{
      if(x.type==='text')return {type:'text',text:x.text};
      const [,mimeType,data]=x.url.match(/^data:(image\/[^;]+);base64,(.+)$/);
      return {type:'image',data,mimeType};
    });
    const modelName=this.models?.find(m=>m.id===this.model)?.name||this.model;
    const p=this.pending={question,modelName,originalDraft:question,queued,options:{files:attachments,access:'read'},text:'',activity:[],progress:{start,last:start,phase:viText("Processing"),approvals:0}};
    if(!queued)this.draft='';
    this.files=[];this.revision++;this.changed(this,'start');
    let error,notice='',stopped=false;
    try{
      const result=await this.link.request('session/prompt',{sessionId:this.sid,prompt});
      stopped=result.stopReason==='cancelled'||!!p.stopRequested;
      if(stopped)notice=viText("Generation stopped");
      else if(p.permissionDenied&&!p.text.trim())notice=viText("Permission declined. The requested action was not approved.");
      else if(result.stopReason!=='end_turn')notice=viText("Turn ended · ")+(result.stopReason||viText("No reason provided"));
      if(!p.text&&!notice)notice=viText("CLI returned no text.");
    }catch(e){
      if(p.stopRequested){stopped=true;notice=viText("Generation stopped")}
      else {error=e;notice=e.message;this.restore(p);this.modelError=true;this.link.close();this.writerMessage=notice}
    }finally{
      clearTimeout(p.cancelTimer);clearTimeout(this.frame);this.frame=undefined;this.pending=undefined;
    }
    if(!error&&(p.nextModel||p.nextOptions?.size)){
      try{await this.applyNextOptions(p)}
      catch(e){
        this.writerMessage=viText("Next message paused. Check the model settings. ")+e.message;
        notice=[notice,this.writerMessage].filter(Boolean).join('\n');
      }
    }
    if(!error||p.text){
      if(!this.id){
        this.id='acp:'+this.remote+':'+randomUUID();this.isNew=false;
        this.label=this.agentName+' · '+(question||attachments[0]?.name||viText('Image')).replace(/\s+/g,' ').slice(0,56);
      }
      const detail=p.permissionDenied&&!notice?viText("Permission declined. The requested action was not approved."):notice;
      const entry={id:randomUUID(),question,modelName,files:attachments.map(files.info),text:p.text,notice:detail,activity:p.activity,durationMs:Math.max(0,Date.now()-start)};
      const status=stopped?'stopped':p.permissionDenied?'denied':'';
      this.turnInfo=turns.remember(this.turnInfo,this.id,this.entries.length,entry,status);
      this.entries.push(entry);
      this.updated=Math.floor(Date.now()/1000);this.record();this.changed(this,'attached');
    }
    if(p.recalling)this.takeText(p.question,p.options.files);
    if(notice)this.followups.pause();
    this.changed(this,p.recalling?'recalled':error?'failed':'done');
    if(error)throw error;
    if(!notice&&!p.recalling)this.followups.next();
  }
  async stop(){
    const p=this.pending;if(!p||p.stopRequested)return;
    this.followups.pause();p.stopRequested=true;this.pulse(p,viText("Stopping"));
    this.link.write({method:'session/cancel',params:{sessionId:this.sid}});
    p.cancelTimer=setTimeout(()=>{if(this.pending===p)this.link.close()},4000);
  }
}
module.exports={RemoteChat};
