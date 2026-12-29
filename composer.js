'use strict';
const {viText}=require('./localization');
const fs=require('./attachments');
const {preferences,modes}=require('./settings');
function setup(client,sessions,draw,active,confirmFull=()=>true,window=require('vscode').window,revision=()=>0){
  const warn=message=>{window.showWarningMessage('vichat · '+message)};
  client.approve=async(method,p,reply)=>{
    const s=[...sessions.values()].find(s=>s.id===p.threadId&&s.pending?.options.access==='write'&&s.pending.id===p.turnId);
    const permissions=method==='item/permissions/requestApproval';
    const deny=()=>reply({result:permissions?{permissions:{},scope:'turn'}:{decision:'decline'}});
    if(!s||!active(s)||s.pending.stopRequested)return deny();
    const token=revision(),cwd=s.cwd,turn=s.pending,exec=method==='item/commandExecution/requestApproval';
    const files=turn.messages.get(p.itemId)?.changes?.map(x=>x.path).join('\n');
    const detail=permissions?JSON.stringify(p.permissions,null,2):exec?p.command||JSON.stringify(p.networkApprovalContext):files||p.grantRoot||p.reason;
    if(!detail){warn(viText("Denied a permission request with missing details."));return deny()}
    const yes=permissions?viText("Allow for this turn"):viText("Allow once");
    const action=await window.showWarningMessage(permissions?viText("Codex needs additional permissions"):exec?viText("Allow Codex to run outside the sandbox?"):viText("Allow Codex to modify these files?"),
      {modal:true,detail:[s.label,p.cwd||s.cwd,
        permissions?viText("Workspace access does not cover these permissions. Approval lasts only for the current turn."):
        viText("Workspace access does not cover this action. Approval applies only to this request."),
        p.reason,detail,p.grantRoot].filter(Boolean).join('\n\n')},yes);
    if(action!==yes||!active(s)||token!==revision()||s.cwd!==cwd||s.pending!==turn||turn.stopRequested||s.access!=='write')return deny();
    reply({result:permissions?{permissions:p.permissions,scope:'turn'}:{decision:'accept'}});
  };
  async function init(s){
    if(s.models||s.loadingModels)return s.loadingModels;
    s.modelError=false;
    s.loadingModels=preferences(s)
      .catch(e=>{s.modelError=true;warn(viText("Could not load models. Retry or continue with the default model. ")+e.message)})
      .finally(()=>{s.loadingModels=null;draw(s)});
    return s.loadingModels;
  }
  async function handle(s,m){
    const preference=['model','effort','tier'].includes(m.type);
    if(!active(s)||s.picking||(s.pending&&(!preference||s.remote)))return;
    if(m.type==='reloadModels')return init(s);
    if(m.type==='access'&&Object.hasOwn(modes,m.value)){
      if(m.value!=='full')s.fullConfirmed=false;
      s.access=m.value;
      s.preferenceEdited=true;
      s.modelMemory?.rememberAccess?.(s);
    }else if(m.type==='model'||m.type==='effort'){
      const option=s.models?.find(x=>x.id===(m.type==='model'?m.value:s.model));
      if(!option)return;
      if(m.type==='model'){
        s.model=option.id;if(!option.efforts.includes(s.effort))s.effort=option.standard;
        if(s.tier&&s.tier!=='default'&&!option.tiers?.some(x=>x.id===s.tier))s.tier='default';
      }else if(option.efforts.includes(m.value))s.effort=m.value;
      else return;
      s.explicit=true;s.explicitTier=true;s.fromThread=false;
    }else if(m.type==='tier'){
      const option=s.models?.find(x=>x.id===s.model);
      if(m.value!=='default'&&!option?.tiers?.some(x=>x.id===m.value))return;
      s.tier=m.value;s.explicitTier=true;
    }else if(m.type==='remove'){
      s.files=s.files.filter(x=>x.id!==m.id);
    }else if(m.type==='attach'||m.type==='drop'){
      s.picking=true;draw(s);
      try{
        if(m.type==='attach'){
          const selected=await window.showOpenDialog({canSelectFiles:true,canSelectFolders:false,canSelectMany:true,
            title:viText("Select images, PDFs, code or text to include in your next message"),openLabel:viText("Attach files")});
          for(const uri of selected||[]){
            if(uri.scheme!=='file'){warn(viText("Only local files are supported."));continue}
            try{fs.add(s.files,await fs.local(uri.fsPath))}catch(e){warn(require('node:path').basename(uri.fsPath)+' · '+e.message)}
          }
        }else{
          if(!Array.isArray(m.items)||m.items.length>8)return;
          for(const x of m.items){
            try{
              if(typeof x.name!=='string'||typeof x.data!=='string'||x.data.length>Math.ceil(fs.maxFile/3)*4)throw Error(viText("Unsupported attachment format or size."));
              fs.add(s.files,await fs.pack(x.name,Buffer.from(x.data,'base64')));
            }catch(e){warn(x.name+' · '+e.message)}
          }
        }
      }finally{s.picking=false;draw(s)}
      return;
    }
    draw(s);
    if(preference){
      s.preferenceEdited=true;
      s.modelMemory?.rememberSelection?.(s);
      await s.modelMemory?.remember(s);
    }
  }
  async function submit(s,value,reply=false){
    if(!active(s)||s.pending||s.picking||typeof value!=='string'||(!value.trim()&&(reply||!fs.hasImage(s.files)))){draw(s,'failed');return}
    if(!reply)s.draft=value;
    if(s.loadingModels){
      s.picking=true;draw(s);
      try{await s.loadingModels}finally{s.picking=false}
      if(!active(s)||s.pending){draw(s,'failed');return}
    }
    if(s.access==='full'&&!s.fullConfirmed&&confirmFull()){
      s.picking=true;draw(s);
      const token=revision(),cwd=s.cwd;
      let yes;
      try{yes=await window.showWarningMessage(viText("Send with full Codex access?"),{modal:true,
        detail:viText("Working folder: ")+s.cwd+viText("\n\nCodex can read and write files outside the project, access the network and run commands without further approval. Trusting this chat applies to later manual sends until you switch permissions or reload. Other chats are unaffected.")},viText("Send with full access"),viText("Trust this chat"))}
      finally{s.picking=false}
      if(![viText("Send with full access"),viText("Trust this chat")].includes(yes)||!active(s)||token!==revision()||s.cwd!==cwd||s.access!=='full'){draw(s,'failed');return}
      const grant=yes===viText("Trust this chat");
      if(grant)s.fullConfirmed=true;
      try{await s.send(value.trim(),false,reply,true)}catch(e){if(grant&&!s.pending)s.fullConfirmed=false;draw(s,'failed');throw e}
      return;
    }
    try{await s.send(value.trim(),false,reply)}catch(e){draw(s,'failed');throw e}
  }
  return {handle,submit,init};
}
module.exports={setup};
