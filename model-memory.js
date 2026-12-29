'use strict';
const {viText}=require('./localization');
const path=require('node:path');
const {createHash}=require('node:crypto');

// Thread choices take precedence on resume. New chats use explicit choices
// made in this window, scoped to one working directory and provider.
function modelMemory(state,warn){
  const models=new Map(),access=new Map();
  const directory=s=>path.resolve(s.cwd||'.');
  const scope=s=>JSON.stringify([directory(s),s.remote||'codex',s.provider||'openai']);
  function rememberSelection(s){
    if(!s.models?.some(m=>m.id===s.model))return;
    models.set(scope(s),s.remote
      ? {id:s.model,values:require('./cli-options').modelPreferences(s.cliOptions)}
      : {model:s.model,effort:s.effort,tier:s.tier||'default'});
  }
  function initialize(s,defaultAccess){
    if(s.remote){
      if(!s.id&&!s.sid)s.saved=models.get(scope(s))||s.saved;
      return;
    }
    s.access=(!s.id&&access.get(directory(s)))||defaultAccess;
  }
  function key(s){
    const hash=createHash('sha256').update(JSON.stringify([s.provider||'openai',s.id])).digest('hex');
    return 'vichat.model.v1.thread.'+hash;
  }
  function read(s){
    return s.id?state.get(key(s)):models.get(scope(s));
  }
  async function remember(s){
    if(!s.id||!s.models?.some(m=>m.id===s.model)||!(s.explicit||s.explicitTier))return;
    const preferences={model:s.model,effort:s.effort,tier:s.tier||'default'};
    try{await state.update(key(s),preferences)}
    catch{warn(viText("Could not save model preferences. This choice still applies."))}
  }
  return {read,remember,initialize,rememberSelection,
    rememberAccess:s=>access.set(directory(s),s.access),resetAccess:()=>access.clear()};
}
module.exports={modelMemory};
