'use strict';
const {viText}=require('./localization');
const {randomUUID}=require('node:crypto');

// Bind queued text to the originating conversation. Never inherit a one-off elevation.
class Followups {
  constructor(s,draw,warn,confirmFull=()=>true){
    this.s=s;this.draw=()=>draw(s);this.warn=warn;this.confirmFull=confirmFull;this.items=[];
  }
  add(text,steer,stale=false){
    const s=this.s,p=s.pending;
    if(typeof text!=='string'||!text.trim())return;
    const item={id:randomUUID(),text:text.trim()};
    this.items.push(item);
    if(s.draft===text)s.draft='';
    if(stale||!p||p.stopRequested){item.paused=true;this.draw();return}
    if(steer)this.steer(item.id);
    else this.draw();
  }
  remove(id){
    this.items=this.items.filter(x=>x.id!==id||x.sending);
    this.draw();
  }
  async steer(id){
    const s=this.s,p=s.pending,item=this.items.find(x=>x.id===id);
    if(!item||item.sending)return;
    if(!p?.id||p.stopRequested||(p.options.access==='full'&&this.confirmFull())){
      item.paused=true;
      this.warn(viText("Could not steer the active turn. Your message is saved. Send it manually when the turn finishes."));
      this.draw();return;
    }
    item.sending=true;this.draw();
    try{
      const response=await s.client.call('turn/steer',{threadId:s.id,expectedTurnId:p.id,
        input:require('./attachments').inputs(item.text,[])});
      if(response?.turnId!==p.id)throw Error(viText('The active turn changed. Review the message before resending.'));
      p.question+='\n\n'+item.text;
      const entry=s.entries.find(x=>x.id===p.id);
      if(entry)entry.question=p.question;
      item.sending=false;this.remove(id);
    }catch(e){
      item.sending=false;item.paused=true;this.draw();this.warn(e.message);
    }
  }
  async next(id){
    const s=this.s;
    const item=id?this.items.find(x=>x.id===id):this.items[0];
    if(!item||s.pending||s.picking||s.deliveryUnknown||item.sending||(!id&&item.paused))return;
    if(s.files.length||(s.access==='full'&&this.confirmFull())){
      item.paused=true;this.draw();this.warn(viText("Remove attachments and leave full access mode before sending a queued message."));return;
    }
    this.items.splice(this.items.indexOf(item),1);
    const revision=s.revision;
    try{await s.send(item.text,true)}
    catch(e){
      // Once a turn starts, the conversation owns recovery. Earlier failures
      // (for example, a retired model) have no pending turn to restore.
      if(s.revision===revision){
        this.items.unshift(item);
        this.pause();
        this.draw();
      }
      this.warn(e.message);
    }
  }
  pause(){for(const item of this.items)item.paused=true}
}
module.exports={Followups};
