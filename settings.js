'use strict';
const {viText}=require('./localization');
const modes={
  read:{label:viText("Read-only"),sandbox:'read-only',approvalPolicy:'never',sandboxPolicy:{type:'readOnly',networkAccess:false}},
  write:{label:viText("Workspace access"),sandbox:'workspace-write',approvalPolicy:'on-request',sandboxPolicy:{
    type:'workspaceWrite',writableRoots:[],networkAccess:false,excludeTmpdirEnvVar:true,excludeSlashTmp:true}},
  full:{label:viText("Full access"),sandbox:'danger-full-access',approvalPolicy:'never',sandboxPolicy:{type:'dangerFullAccess'}}
};
async function catalog(client,provider){
  const models=[],seen=new Set(),pages=new Set();
  let cursor;
  do{
    if(pages.has(cursor)||pages.size>=100)throw Error(viText('The model list did not finish. Refresh the connection.'));
    pages.add(cursor);
    const page=await client.call('model/list',{limit:100,includeHidden:false,modelProvider:provider||undefined,cursor});
    if(!Array.isArray(page?.data))throw Error(viText('The CLI returned an invalid model list.'));
    for(const m of page.data){
      if(m?.hidden||typeof m?.model!=='string'||!m.model||seen.has(m.model))continue;
      seen.add(m.model);
      const tiers=Array.isArray(m.serviceTiers)?m.serviceTiers.filter(x=>x?.id).map(x=>({id:x.id,name:x.name||x.id,description:x.description||''})):[];
      const efforts=Array.isArray(m.supportedReasoningEfforts)
        ?m.supportedReasoningEfforts.map(x=>x?.reasoningEffort).filter(x=>typeof x==='string'):[];
      models.push({id:m.model,name:m.displayName||m.model,efforts,standard:m.defaultReasoningEffort,
        tiers,image:Array.isArray(m.inputModalities)&&m.inputModalities.includes('image'),default:m.isDefault});
    }
    cursor=page.nextCursor;
  }while(cursor);
  if(!models.length)throw Error(viText("No models available. Check your Codex CLI login."));
  return models;
}
async function preferences(s){
  const config=s.id?{}:(await s.client.call('config/read',{cwd:s.cwd}).catch(()=>({}))).config||{};
  s.provider=s.provider||config.model_provider||undefined;
  const models=await catalog(s.client,s.provider);
  const saved=s.modelMemory?.read(s);
  const cached=saved&&models.find(m=>m.id===saved.model);
  const current=cached?.id||s.baseModel||config.model;
  const match=models.find(m=>m.id===current);
  s.models=models;
  s.model=current||(s.id?undefined:models.find(m=>m.default)?.id||models[0].id);
  const effort=cached?saved.effort:s.baseEffort||config.model_reasoning_effort;
  const active=match||models.find(m=>m.id===s.model);
  s.effort=active?.efforts.includes(effort)?effort:active?.standard;
  const tier=cached?saved.tier:s.baseTier||config.service_tier;
  s.tier=active?.tiers?.some(x=>x.id===tier)?tier:'default';
  s.fromThread=!!s.id&&!s.baseModel&&!cached;
  if(cached){s.explicit=true;s.explicitTier=true}
}
function options(s){
  const selected=s.models?.find(x=>x.id===s.model);
  if(!selected&&s.explicit)throw Error(viText("Select an available model"));
  if(s.files.some(f=>f.url)&&selected&&!selected.image)throw Error(viText("This model does not support images. Switch models or remove images."));
  const model=s.explicit&&selected?selected.id:undefined;
  const effort=s.explicit&&selected?.efforts.includes(s.effort)?s.effort:undefined;
  const tierOk=s.tier==='default'||selected?.tiers?.some(x=>x.id===s.tier);
  const serviceTier=s.explicitTier&&tierOk?s.tier:undefined;
  return {access:s.access,model,effort,serviceTier,files:s.files.slice()};
}
module.exports={modes,preferences,catalog,options};
