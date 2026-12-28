'use strict';
const {viText}=require('./localization');
const {execFile}=require('node:child_process'),path=require('node:path'),os=require('node:os');
const cli=require('./cli-paths');
function agy(raw){
  const windows=[];
  for(const g of raw.command?.data?.groups||[]){
    for(const b of g.buckets||[]){
      const minutes=({weekly:10080,'5h':300})[b.window];
      const f=b.remaining_fraction;
      if(!minutes||!Number.isFinite(f)||f<0||f>1)continue;
      const reset=Date.parse(b.reset_time)/1000;
      windows.push({label:g.name,minutes,remaining:f*100,reset:reset>0?reset:undefined});
    }
  }
  if(raw.status!=='SUCCESS'||!windows.length)throw Error('No account limits');
  return {windows,checked:Date.now()};
}
function cursor(text){
  const windows=[];
  for(const [key,label] of [['Included',viText("Plan total")],['Auto','Auto'],['API','API']]){
    const match=text.match(new RegExp('^\\s*'+key+'\\s+(\\d+(?:\\.\\d+)?)% used\\b','mi'));
    if(!match&&key==='Included')throw Error('Missing included usage');
    if(match)windows.push({label,remaining:Math.max(0,100-Number(match[1]))});
  }
  const reset=text.match(/Resets\s+([^\r\n]{1,35})/i)?.[1]?.trim();
  const extra=text.match(/On-Demand\s+(\$[\d,.]+(?:\s*\/\s*\$[\d,.]+)?|Disabled)/i)?.[1];
  const note=[reset&&reset+viText(" reset"),extra&&(extra==='Disabled'?viText("Pay-as-you-go disabled"):viText("Pay-as-you-go ")+extra)].filter(Boolean).join(' · ');
  return {windows,note,checked:Date.now()};
}
function read(provider){
  const ant=provider==='antigravity';
  if(!ant&&provider!=='cursor')throw Error('Unknown provider');
  const bin=cli.executable(provider);
  const exe=ant?bin:'/usr/bin/python3';
  const args=ant?['usage','--json']:['-I',path.join(__dirname,'cursor-usage.py'),bin];
  const env=cli.environment(bin);
  return new Promise((resolve,reject)=>execFile(exe,args,{cwd:os.tmpdir(),env,timeout:28000,maxBuffer:512*1024},(err,stdout)=>{
    if(err)return reject(Error('Quota unavailable'));
    try{resolve(ant?agy(JSON.parse(stdout)):cursor(stdout))}catch(e){reject(e)}
  }));
}
// Keep reads separate from ACP and never replace the other provider's quota.
function quotas(post,active,fetch=read){
  const cache=new Map(),loading=new Set();
  let closed=false;
  async function refresh(force=false){
    const provider=active();
    if(closed||!['cursor','antigravity'].includes(provider))return;
    const data=cache.get(provider),fresh=data&&Date.now()-data.checked<(provider==='cursor'?300000:60000);
    const emit=msg=>{if(!closed&&active()===provider)post({type:'usage',provider,...msg})};
    if(!force&&fresh)return emit({data});
    emit({data,loading:true});
    if(loading.has(provider))return;
    loading.add(provider);
    try{
      const next=await fetch(provider);
      cache.set(provider,next);emit({data:next});
    }catch{emit({error:true,data})}
    finally{loading.delete(provider)}
  }
  return {refresh,dispose(){closed=true}};
}
module.exports={agy,cursor,read,quotas};
