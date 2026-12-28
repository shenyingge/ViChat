'use strict';
const v=require('vscode'),fs=require('node:fs').promises,path=require('node:path');
const {localRef,candidates}=require('./navigation');
const types={'.jpg':'jpeg','.jpeg':'jpeg','.png':'png','.webp':'webp','.gif':'gif','.svg':'svg+xml','.htm':'html','.html':'html'};
async function preview(target,cwd,html){
  if(typeof target!=='string'||target.length>4096||/[\r\n<>\0]/.test(target))return;
  const ref=localRef(target);
  if(!ref)return;
  const list=await candidates(ref.value,cwd);
  if(list.length!==1)return;
  const file=await fs.realpath(list[0]);
  const type=types[path.extname(file).toLowerCase()];
  if(!type||html!==(type==='html'))return;
  const roots=[cwd,...(v.workspace.workspaceFolders||[]).map(r=>r.uri.fsPath)].filter(Boolean);
  let allowed=false;
  for(const root of roots){
    try{
      const rel=path.relative(await fs.realpath(root),file);
      if(!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel)){allowed=true;break}
    }catch{}
  }
  if(!allowed||(await fs.stat(file)).size>8*1024*1024)return;
  return html?fs.readFile(file,'utf8'):'data:image/'+type+';base64,'+await fs.readFile(file,'base64');
}
module.exports={preview};
