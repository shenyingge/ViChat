'use strict';
const {viText}=require('./localization');
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const known={cursor:['agent','ask','plan'],antigravity:['auto','accept-edits','plan','default']};
function modeMemory(storage,trusted){
  function key(s){
    if(!trusted()||!Object.hasOwn(known,s.remote)||!path.isAbsolute(s.cwd||''))return;
    try{
      const real=fs.realpathSync.native(s.cwd),stat=fs.statSync(real,{bigint:true});
      if(!stat.isDirectory())return;
      const id=createHash('sha256').update(JSON.stringify([s.remote,real,String(stat.dev),String(stat.ino),String(stat.birthtimeNs)])).digest('hex');
      return 'vichat.mode.v1.'+id;
    }catch{return}
  }
  function read(s){
    const id=key(s);
    if(!id||s.modeKey!==id)return;
    const mode=storage.get(id);
    if(known[s.remote].includes(mode))return mode;
  }
  async function write(s,mode){
    const id=key(s);
    if(!id||s.modeKey!==id)throw Error(viText("Project directory or trust changed. Permissions were not saved."));
    if(mode!==undefined&&!known[s.remote].includes(mode))throw Error(viText("This mode cannot be remembered."));
    await storage.update(id,mode);
  }
  return {key,read,write};
}
module.exports={modeMemory};
