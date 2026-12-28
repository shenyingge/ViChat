'use strict';
const {viText}=require('./localization');
function snapshot(raw){
  const main=raw.rateLimitsByLimitId?.codex||raw.rateLimits||{};
  const windows=[];
  for(const bucket of new Set([main,...Object.values(raw.rateLimitsByLimitId||{})])){
    if(!bucket||bucket!==main&&bucket.limitId===main.limitId)continue;
    for(const w of [bucket.primary,bucket.secondary]){
      if(!Number.isFinite(w?.usedPercent))continue;
      windows.push({label:bucket===main?'':bucket.limitName||bucket.limitId||'',
        remaining:Math.max(0,Math.min(100,100-w.usedPercent)),minutes:w.windowDurationMins,reset:w.resetsAt});
    }
  }
  const credits=main.credits||raw.rateLimits?.credits;
  return {windows,balance:credits?.unlimited?viText("Unlimited"):credits?.balance??null,
    allowed:raw.ordinaryUsageAllowed,checked:Date.now()};
}
function usage(client,post,visible){
  let last,loading=false,timer,closed=false,account=0;
  async function read(force=false){
    if(closed||!visible()||loading)return;
    if(!force&&last&&Date.now()-last.checked<60000){post({type:'usage',data:last});return}
    const generation=account;
    loading=true;
    try{
      const result=await client.call('account/rateLimits/read',{excludeResetCreditDetails:true});
      if(generation!==account)return;
      last=snapshot(result);
      if(!closed)post({type:'usage',data:last});
    }catch{
      if(!closed&&generation===account)post({type:'usage',error:true,data:last});
    }finally{loading=false;if(generation!==account)changed()}
  }
  function changed(reset=false){
    if(reset){
      account++;last=undefined;
      if(!closed)post({type:'usage',data:null});
    }
    if(timer||closed)return;
    timer=setTimeout(()=>{timer=null;read(true)},3000);
  }
  const poll=setInterval(()=>read(),90000);
  return {read,changed,dispose(){closed=true;clearTimeout(timer);clearInterval(poll)}};
}
module.exports={snapshot,usage};
