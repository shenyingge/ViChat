#!/usr/bin/env node
'use strict';
const restore=require('node:path').basename(__filename)==='fixture-acp'&&process.env.VICHAT_RESTORE_FIXTURE;
// The interactive usage probe must not wait for a JSON-RPC session.
if(!process.argv.includes('acp'))process.exit(0);
const allowed=restore==='cursor'?'ask':'plan';
let mode=restore?(restore==='cursor'?'agent':'auto'):'plan';
const readline=require('node:readline');
const lines=readline.createInterface({input:process.stdin});
const send=message=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...message})+'\n');
const select=(id,currentValue,items)=>({id,category:id,type:'select',currentValue,
  options:items.map(value=>({name:value,value}))});
const catalog=()=>({configOptions:[
  select('mode',mode,restore?[allowed,restore==='cursor'?'agent':'auto']:['plan','default']),
  select('model','one',['one','two']),
  select('thought_level','low',['low','high'])
]});
let active;
lines.on('line',line=>{
  const {id,method,params,result}=JSON.parse(line);
  const reply=value=>send({id,result:value});
  const update=(sessionId,text)=>send({method:'session/update',params:{sessionId,update:{
    sessionUpdate:'agent_message_chunk',content:{type:'text',text}
  }}});
  if(method==='initialize')return reply({protocolVersion:1,agentCapabilities:{loadSession:true,promptCapabilities:{image:true}}});
  if(method==='session/new')return reply({sessionId:'test',...catalog()});
  if(method==='session/load'){
    if(restore){
      send({method:'session/update',params:{sessionId:params.sessionId,update:{
        sessionUpdate:'user_message_chunk',content:{type:'text',text:'Earlier question'}
      }}});
      update(params.sessionId,'Earlier reply');
    }
    return reply(catalog());
  }
  if(restore&&method==='session/set_config_option'&&params.configId==='mode'&&params.value===allowed)mode=allowed;
  if(method==='session/set_config_option')return reply(catalog());
  if(method==='test/exit')return process.exit(1);
  if(method==='session/cancel'){
    if(active)send({id:active,result:{stopReason:'cancelled'}});
    return;
  }
  if(id==='permit'&&result){
    if(result.outcome?.outcome==='selected')update('test','Approved');
    return send({id:active,result:{stopReason:'end_turn'}});
  }
  if(method!=='session/prompt')return;
  if(restore)require('node:fs').appendFileSync(require('node:path').join(__dirname,'prompt-received'),'1');
  active=id;
  const prompt=params.prompt[0].text;
  if(prompt.startsWith('mixed attachments')){
    update('test',JSON.stringify(params.prompt));
    return reply({stopReason:'end_turn'});
  }
  if(prompt.startsWith('disconnect')){
    update('test','Partial');
    return process.stdout.write('\n',()=>process.exit(1));
  }
  if(restore&&prompt==='paired/'+restore){
    update(params.sessionId,prompt);
    return reply({stopReason:'end_turn'});
  }
  if(prompt==='wait')return;
  if(prompt==='permission'){
    return send({id:'permit',method:'session/request_permission',params:{
      sessionId:'test',toolCall:{kind:'edit'},options:[{kind:'allow_once',optionId:'one'}]
    }});
  }
  update('other','Foreign text');
  update(params.sessionId,'First');
  update(params.sessionId,' second');
  reply({stopReason:'end_turn'});
});
