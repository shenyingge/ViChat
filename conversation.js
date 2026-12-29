'use strict';
const {viText}=require('./localization');
const {answer,output,accumulate}=require('./events');
const questions=require('./questions');

// Another client may answer before our steer acknowledgement, or the server
// may include the reply only in its final snapshot.
function collectReplies(p,items){
  let changed=false;
  for(const item of items){
    if(item?.type!=='userMessage')continue;
    for(const part of item.content||[]){
      if(part.type!=='text')continue;
      for(const reply of questions.parse(part.text)||[]){
        const replies=p.replies??=[];
        if(replies.some(r=>r.id===reply.id&&r.index===reply.index))continue;
        replies.push(reply);changed=true;
      }
    }
  }
  return changed;
}

// A conversation owns its draft and active turn even when another tab has focus.
class Conversation {
  constructor(client,thread,uri,changed){
    Object.assign(this,{client,uri,changed,id:thread.id,projectId:thread.projectId,cwd:thread.cwd,label:thread.label,
      access:'read',externalBusy:thread.status?.type==='active',files:[],provider:thread.modelProvider,baseModel:thread.model,baseEffort:thread.reasoningEffort,updated:thread.updatedAt,entries:[],draft:'',revision:0,polls:0});
  }
  async load(older=false,force=true){
    if(!this.id||this.pending||this.loading||this.recovering&&!force||older&&!this.cursor)return;
    const rev=this.revision,wasBusy=this.externalBusy;
    this.loading=true;
    try{
      if(!older&&!force){
        const t=await this.client.read(this.id);
        const active=t.status?.type==='active';
        if(!this.externalBusy&&!active&&t.updatedAt===this.updated&&++this.polls<5)return;
        this.externalBusy=active;
        this.updated=t.updatedAt;this.polls=0;
      }
      if(this.revision!==rev)return;
      const page=await this.client.turns(this.id,older?this.cursor:undefined);
      if(this.revision!==rev)return;
      const updated=await this.syncHistory(page,rev,older);
      if(this.revision!==rev||(!force&&!updated&&wasBusy===this.externalBusy))return;
      this.changed(this);
    }finally{this.loading=false}
  }
  // Server pages arrive newest first. Replace the overlapping suffix in
  // server order: another window may have inserted or withdrawn a turn.
  async syncHistory(page,rev,older=false){
    const previous=new Map(this.entries.map((r,i)=>[r.id,{r,i}]));
    const incoming=new Map();
    let anchor=this.entries.length,cursor,busy=page.data[0]?.status==='inProgress';
    const cursors=new Set(older?[this.cursor]:[]);
    let changed=false;
    for(let n=0;n<4;n++){
      if(this.revision!==rev)return;
      for(const t of page.data){
        const row=answer(t);
        if(!row||incoming.has(row.id))continue;
        const known=previous.get(row.id);
        if(known)anchor=Math.min(anchor,known.i);
        incoming.set(row.id,row);
      }
      cursor=page.nextCursor;
      if(cursor&&cursors.has(cursor))throw Error(viText('History pagination stalled. Reload the chat.'));
      if(cursor)cursors.add(cursor);
      if(!cursor||anchor<this.entries.length||((older||!this.entries.length)&&incoming.size)||n===3)break;
      page=await this.client.turns(this.id,cursor);
    }
    if(this.revision!==rev)return;
    const fresh=[];
    for(const row of [...incoming.values()].reverse()){
      const prev=previous.get(row.id)?.r;
      if(!prev){fresh.push(row);continue}
      if(older)continue;
      // Retain richer local output and replies when a snapshot is partial.
      const text=prev.text||'';
      for(const prompt of row.prompts||[]){
        const old=prev.prompts?.find(q=>q.id===prompt.id);
        if(!old||old.questions.length!==prompt.questions.length)continue;
        if(prompt.values){
          if(JSON.stringify(old.values)!==JSON.stringify(prompt.values))changed=true;
          old.values=prompt.values;
        }
        else if(old.values)prompt.values=old.values;
      }
      if(!text&&row.text)fresh.push(row);
      else if(row.text&&row.text.length>text.length&&row.text.startsWith(text))
        fresh.push({...prev,text:row.text,durationMs:row.durationMs??prev.durationMs,notice:row.notice||prev.notice});
      else fresh.push(prev);
    }
    if(older){this.cursor=cursor;this.entries.unshift(...fresh);return true}
    this.externalBusy=busy;
    if(!fresh.length&&(busy||page.data.length))return false;
    const replace=!cursor||anchor===this.entries.length||anchor===0;
    const offset=replace?0:anchor;
    // Unchanged background polls should not serialize the entire chat to the webview.
    if(!changed&&(!replace||cursor===this.cursor)&&offset+fresh.length===this.entries.length&&
        fresh.every((row,i)=>row===this.entries[offset+i]))return false;
    if(replace){this.entries=fresh;this.cursor=cursor}
    else this.entries.splice(anchor,this.entries.length-anchor,...fresh);
    return true;
  }
  // A lost acknowledgement does not tell us whether the server accepted the turn.
  // Preserve the user's work and require a history check before another dispatch.
  lostDelivery(p){
    clearTimeout(this.frame);this.frame=undefined;
    this.deliveryUnknown=true;
    this.partialAnswer=output([...p.messages.values()],p.replies).text||p.text||'';
    this.writerMessage=viText('Connection lost. Reconnect to check history before sending again. Nothing will be resent automatically.');
    this.client.release?.(this.id);
  }
  async reconnect(){
    if(!this.id||this.pending)return;
    const rev=++this.revision;
    await this.client.attach(this.id,this.cwd,this.explicit?this.model:undefined);
    try{
      const page=await this.client.turns(this.id);
      if(page.data[0]?.status==='inProgress')throw Error(viText('The original chat is still generating a reply. Try later.'));
      await this.syncHistory(page,rev);
      if(this.revision!==rev)return;
      this.writerMessage=this.deliveryUnknown
        ?viText('History refreshed. Review the latest reply before resending your draft.')
        :viText('The original chat is ready. Your draft is unsent.');
      this.writerBusy=false;
      this.deliveryUnknown=false;
    }finally{this.client.release(this.id)}
  }
  async send(question,queued=false,reply=false,approved=false){
    if(this.deliveryUnknown)throw Error(viText('Reconnect to check history before sending.'));
    if(this.pending)throw Error(viText("A response is already in progress. Try again shortly."));
    const options=require('./settings').options(reply?{...this,files:[]}:this);
    const originalDraft=queued?question:this.draft||question;
    if(!queued&&!reply)this.draft='';
    this.writerBusy=false;
    this.writerMessage='';this.partialAnswer='';
    if(!reply)this.files=[];
    this.revision++;
    const p=this.pending={question:reply?require('./questions').display(question):question,reply,originalDraft,queued,options,text:'',messages:new Map()};
    p.selection={model:this.model,effort:this.effort,tier:this.tier};
    this.changed(this,'start');
    try{
      let latest;
      if(this.id){
        latest=await this.client.turns(this.id);
        if(this.pending!==p)return;
        if(p.stopRequested)return this.cancelBeforeSend(p);
        if(reply&&latest.data[0]?.id!==this.entries.at(-1)?.id)throw Error(viText("New messages arrived. Refresh before replying."));
        if(latest.data[0]?.status==='inProgress')throw Error(viText("Another window is generating a response. Refresh shortly."));
      }
      this.id=await this.client.attach(this.id,this.cwd,options.model,this.projectId);
      if(this.pending!==p)return;
      if(p.stopRequested)return this.cancelBeforeSend(p);
      if(latest){
        const locked=await this.client.turns(this.id);
        if(this.pending!==p)return;
        if(p.stopRequested)return this.cancelBeforeSend(p);
        await this.syncHistory(locked,this.revision);
        if(this.pending!==p)return;
        if(p.stopRequested)return this.cancelBeforeSend(p);
        if(locked.data[0]?.id!==latest.data[0]?.id||locked.data[0]?.status==='inProgress')
          throw Error(viText("Another window updated this chat. Review the changes before sending your saved draft."));
      }
      // The confirmation setting can change while the writer is attaching.
      if(options.access==='full'&&!approved&&!this.fullConfirmed&&this.confirmFull?.())
        throw Error(viText("Full access now requires confirmation. Review the draft and send again."));
      if(this.isNew){this.label=(question||options.files[0]?.name||viText('Image')).slice(0,64);this.isNew=false}
      this.changed(this,'attached');
      p.sending=true;
      const {turn}=await this.client.send(this.id,question,options);
      if(this.pending!==p)return;
      p.id=turn.id;
      if(p.stopRequested)await this.stop();
    }catch(err){
      if(this.pending!==p)return;
      if(p.id){p.stopRequested=false;p.recalling=false;this.changed(this);throw err}
      this.pending=undefined;
      if(p.recalling)this.takeText(p.question,p.options.files);else this.restore(p);
      if(!p.sending||err.code==='RPC_REJECTED')this.client.release?.(this.id);
      else this.lostDelivery(p);
      if(!p.sending&&err.code==='WRITER_BUSY'){
        this.writerBusy=true;
        this.changed(this,'failed');
        return;
      }
      this.changed(this,'failed');
      throw err;
    }
  }
  restore(p){
    if(p.reply)return;
    if(this.followups&&p.question&&(p.queued||this.draft)){
      this.followups.items.unshift({id:require('node:crypto').randomUUID(),text:p.question,paused:true});
    }else if(!this.draft)this.draft=p.originalDraft??p.question;
    if(p.options.files?.length&&!p.queued){
      const existing=new Set(this.files.map(f=>f.id));
      this.files=[...p.options.files.filter(f=>!existing.has(f.id)),...this.files];
    }
    this.followups?.pause();
  }
  // Never overwrite a newer draft or let it become an automatic follow-up.
  takeText(text,files=[]){
    this.followups?.pause();
    if(this.draft&&this.draft!==text)this.followups.items.unshift({id:require('node:crypto').randomUUID(),text:this.draft,paused:true});
    this.draft=text;
    if(files.length)this.files=files.slice();
  }
  takeQueued(id){
    const item=this.followups.items.find(x=>x.id===id);
    if(!item||item.sending)return;
    this.followups.items.splice(this.followups.items.indexOf(item),1);
    this.takeText(item.text);
    this.changed(this,'recalled');
  }
  cancelBeforeSend(p){
    this.pending=undefined;this.client.release?.(this.id);
    if(!p.reply)this.takeText(p.question,p.options.files);
    this.changed(this,'recalled');
  }
  async recall(revision){
    const p=this.pending;
    if(!p||revision!==this.revision||p.recalling||p.stopRequested)return;
    p.recalling=true;this.changed(this);
    try{await this.stop()}
    catch(e){
      if(this.pending===p){p.recalling=false;p.stopRequested=false;this.changed(this);throw e}
    }
  }
  async stop(){
    this.followups?.pause();
    const p=this.pending;
    if(!p)return;
    p.stopRequested=true;
    if(!p.id||p.interrupting)return;
    p.interrupting=true;
    try{await this.client.stop(this.id,p.id)}
    catch(error){
      if(this.pending===p){p.stopRequested=false;p.interrupting=false;this.changed(this)}
      throw error;
    }
  }
  notify(method,data){
    const p=this.pending;
    if(!p)return;
    if(method==='disconnected'){
      if(data?.threadId&&data.threadId!==this.id)return;
      clearTimeout(this.frame);this.frame=undefined;
      this.pending=undefined;
      this.restore(p);
      if(p.sending&&this.id)this.lostDelivery(p);
      this.changed(this,'disconnected');
      return;
    }
    if(!p.sending||data.threadId!==this.id)return;
    const turn=data.turn;
    const turnId=data.turnId||turn?.id;
    if(!turnId||p.id&&turnId!==p.id)return;
    if(method==='turn/started'){p.id=turnId;return}
    if(method==='turn/completed'){
      collectReplies(p,turn.items||[]);
      for(const item of turn.items||[])accumulate(p.messages,'item/completed',{item});
      const row=output([...p.messages.values()],p.replies);
      const failed=turn.status==='failed';
      const notice=failed?viText("Generation failed · ")+(turn.error?.message||viText("Try again")):turn.status==='interrupted'?viText("Generation stopped"):'';
      this.entries.push({id:turnId,durationMs:turn.durationMs,question:p.question,files:p.options.files.map(require('./attachments').info),...row,notice});
      if(p.recalling)this.takeText(p.question,p.options.files);
      else if(failed)this.restore(p);
      this.pending=undefined;this.externalBusy=false;
      clearTimeout(this.frame);this.frame=undefined;
      if(p.stopRequested||turn.status!=='completed')this.followups?.pause();
      this.changed(this,p.recalling?'recalled':failed?'failed':'done');
      if(!p.stopRequested&&turn.status==='completed')this.followups?.next();
      if(!this.pending)this.client.release?.(this.id);
      return;
    }
    const replied=method==='item/completed'&&collectReplies(p,[data.item]);
    if(!replied&&!accumulate(p.messages,method,data))return;
    if(!this.frame)this.frame=setTimeout(()=>{
      this.frame=undefined;
      if(this.pending!==p)return;
      Object.assign(p,output([...p.messages.values()],p.replies));
      this.changed(this,'stream');
    },48);
  }
}
module.exports={Conversation};
