'use strict';
const {viText}=require('./localization');
const v=require('vscode'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const temporary=new Set();

async function launch(uri){
  if(!await v.env.openExternal(uri))throw Error(viText("Could not open the default browser."));
}
async function web(url){
  if(typeof url!=='string'||!/^https?:\/\//i.test(url)||/[\0-\x20]/.test(url))return;
  const uri=v.Uri.parse(url,true);
  if(uri.authority)return launch(uri);
}
async function local(file,suffix,valid){
  if(!/\.html?$/i.test(await fs.realpath(file)))throw Error(viText("The destination is not an HTML file."));
  if(valid())return launch(v.Uri.parse(pathToFileURL(file).href+suffix,true));
}
async function remove(dir){
  if(temporary.delete(dir))await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});
}
async function snippet(html,valid){
  if(typeof html!=='string'||!html.trim())return;
  if(Buffer.byteLength(html)>8*1024*1024)throw Error(viText("The HTML snippet exceeds 8 MB."));
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'vichat-'));
  temporary.add(dir);
  const file=path.join(dir,'preview.html');
  const head=`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"><meta name="referrer" content="no-referrer">`;
  try{
    await fs.writeFile(file,head+html,{flag:'wx',mode:0o600});
    if(!valid())return remove(dir);
    await launch(v.Uri.file(file));
    setTimeout(()=>remove(dir),3600000).unref();
  }catch(e){await remove(dir);throw e}
}
function dispose(){for(const dir of temporary)remove(dir)}
module.exports={web,local,snippet,dispose};
