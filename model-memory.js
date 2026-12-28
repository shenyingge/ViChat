'use strict';
const {viText}=require('./localization');
const {createHash}=require('node:crypto');

// One key per provider and thread. Unsaved chats never change Codex defaults.
function modelMemory(state,warn){
  function key(s){
    const hash=createHash('sha256').update(JSON.stringify([s.provider||'openai',s.id])).digest('hex');
    return 'vichat.model.v1.thread.'+hash;
  }
  function read(s){
    return s.id?state.get(key(s)):undefined;
  }
  async function remember(s){
    if(!s.id||!s.models?.some(m=>m.id===s.model)||!(s.explicit||s.explicitTier))return;
    const preferences={model:s.model,effort:s.effort,tier:s.tier||'default'};
    try{await state.update(key(s),preferences)}
    catch{warn(viText("Could not save model preferences. This choice still applies."))}
  }
  return {read,remember};
}
module.exports={modelMemory};
