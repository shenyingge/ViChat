'use strict';
// VS Code owns recording, persistence and reset. The scopes are private to Vim
// and embedded views: never let a plain letter or Space prefix bind globally.
const path=require('node:path'),fs=require('node:fs');
const jsonc=require('./vendor/jsonc-parser/parser');
const keymap=require('./keymap');
const prefix='vichat.bind.';
const actions=new Map(keymap.entries.map(entry=>[entry.id,entry]));
function decode(id,label){
  const {group}=actions.get(id);
  const key=label.trim().toLowerCase();
  if(group==='inline'){
    if(/^alt\+[a-z]$/.test(key))return 'Alt+'+key.at(-1).toUpperCase();
    return {enter:'Enter','cmd+enter':'Cmd+Enter','ctrl+enter':'Ctrl+Enter'}[key]||'';
  }
  if(id==='open'&&key==='enter')return 'Enter';
  const parts=key.split(/\s+/).map(k=>{
    if(k==='space')return 'Space';
    if(/^shift\+[a-z]$/.test(k))return k.at(-1).toUpperCase();
    return /^[a-z/]$/.test(k)?k:'';
  });
  if(parts.includes('')||parts.length>2)return '';
  if(group==='editor')return (parts[0]==='Space'?'':'Space ')+parts.join(' ');
  return parts.join(parts.includes('Space')?' ':'');
}
function parse(text){
  const errors=[];
  const rows=jsonc.parse(text.replace(/^\uFEFF/,''),errors,{allowTrailingComma:true,allowEmptyContent:true});
  if(errors.length||rows!==undefined&&!Array.isArray(rows))throw Error('Invalid keybindings.json');
  const result={};
  for(const row of rows||[]){
    if(typeof row?.command!=='string'||typeof row.key!=='string')continue;
    const disabled=row.command.startsWith('-'),cmd=disabled?row.command.slice(1):row.command;
    if(!cmd.startsWith(prefix))continue;
    const id=cmd.slice(prefix.length);
    if(!actions.has(id))continue;
    if(disabled){
      if(!Object.hasOwn(result,id))result[id]=null;
    }else result[id]=decode(id,row.key);
  }
  return result;
}
function watch(ctx){
  if(!ctx.globalStorageUri?.fsPath)return;
  const home=path.resolve(ctx.globalStorageUri.fsPath,'../..');
  const file=path.join(home,'keybindings.json');
  function refresh(){
    try{
      const text=fs.readFileSync(file,'utf8');
      keymap.setNative(parse(text));
    }catch(e){
      if(e.code==='ENOENT')keymap.setNative({});
      // Keep the last valid map during partial JSONC edits.
    }
  }
  refresh();
  fs.watchFile(file,{persistent:false,interval:400},refresh);
  ctx.subscriptions.push({dispose:()=>fs.unwatchFile(file,refresh)});
}
module.exports={watch,parse,decode};
