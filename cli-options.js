'use strict';

// Only pass advertised session choices to the webview. No command-line flags
// or arbitrary config keys can be supplied by a chat message.
const names=new Set(['mode','thought_level','model_config','reasoning','reasoning_effort','effort','thinking','fast','context']);
const flatten=xs=>(Array.isArray(xs)?xs:[]).flatMap(o=>Array.isArray(o.options)?flatten(o.options):[o]);
function options(data){
  const result=[];
  for(const x of data.configOptions||[]){
    if(x.type!=='select'||typeof x.id!=='string'||x.category==='model'||x.id==='model')continue;
    if(!names.has(x.category)&&!names.has(x.id))continue;
    const items=flatten(x.options).filter(y=>typeof y.value==='string').map(({value,name,description})=>({value,name,description}));
    if(items.length)result.push({id:x.id,category:x.id==='mode'?'mode':x.category,name:x.name,currentValue:x.currentValue,options:items});
  }
  if(!result.some(x=>x.category==='mode')&&data.modes?.availableModes?.length){
    result.push({id:'mode',category:'mode',legacy:true,currentValue:data.modes.currentModeId,
      options:data.modes.availableModes.map(({id,name,description})=>({value:id,name,description}))});
  }
  return result;
}
function modelPreferences(list){
  return Object.fromEntries((list||[]).filter(x=>x.category!=='mode'&&typeof x.currentValue==='string').map(x=>[x.id,x.currentValue]));
}
function previous(t){
  // Cursor previously returned bracketed defaults as part of a single ID.
  const old=t.provider==='cursor'&&t.model?.match(/^([^[]+)\[([^\]]*)\]$/);
  if(!old)return {id:t.model,values:t.modelOptions||{}};
  const values=Object.fromEntries(old[2].split(',').map(s=>s.split('=')).filter(x=>x.length===2));
  return {id:old[1],values};
}
module.exports={options,modelPreferences,previous};
