'use strict';
const {viText}=require('./localization');
const path=require('node:path'),os=require('node:os');
const {projects,projectIndex}=require('./projects');
const valid=d=>typeof d==='string'&&path.isAbsolute(d);
const unique=dirs=>[...new Set(dirs.filter(valid).map(d=>path.resolve(d)))];
const folder=d=>'folder:'+d;

// Directory ownership is local. The Codex project catalog is a read-only import.
function directoryLibrary(state,workspace,client){
  const read=(key)=>state.get('vichat.'+key,[]);
  const write=(key,value)=>state.update('vichat.'+key,value);
  const roots=()=>unique((workspace.workspaceFolders||[]).filter(f=>f.uri.scheme==='file').map(f=>f.uri.fsPath));
  let native=read('imported.v1'),pending,refreshed=0;
  function refresh(){
    if(pending)return pending;
    if(Date.now()-refreshed<30000)return Promise.resolve();
    pending=projects(client).then(async rows=>{
      const next=rows.map(p=>({id:p.id,name:p.name,roots:unique((p.roots||[]).map(r=>r.path)).map(path=>({path}))})).filter(p=>p.id&&p.roots.length);
      if(JSON.stringify(native)!==JSON.stringify(next)){
        native=next;await write('imported.v1',native);
      }
      refreshed=Date.now();
    }).catch(()=>{}).finally(()=>{pending=null});
    return pending;
  }
  function pins(){
    const byId=new Map(native.map(p=>[p.id,p.roots[0].path]));
    return unique(read('pinned').map(id=>id.startsWith('folder:')?id.slice(7):byId.get(id)));
  }
  async function favorite(dir,on){
    const ids=new Set(native.filter(p=>p.roots[0].path===dir).map(p=>p.id));
    const next=read('pinned').filter(id=>id!==folder(dir)&&!ids.has(id));
    if(on)next.unshift(folder(dir));
    await write('pinned',next);
  }
  function remember(cwd){
    if(!valid(cwd)||read('recentDirs')[0]===cwd)return;
    return write('recentDirs',unique([cwd,...read('recentDirs')]).slice(0,24));
  }
  function add(cwd){return write('localDirs',unique([cwd,...read('localDirs')]))}
  function index(current,remote,preferred){
    const dirs=unique([...roots(),...pins(),...read('localDirs')]);
    const history=unique([current?.cwd,...read('recentDirs'),...remote.map(t=>t.cwd)]);
    return projectIndex(native,dirs,read('pinned'),preferred,current,history);
  }
  function list(current,remote){
    const items=new Map(),favorites=pins(),home=os.homedir();
    const active=valid(current?.cwd)?path.resolve(current.cwd):null;
    function insert(dir,group,name,nativeId){
      if(!valid(dir))return;
      const root=path.resolve(dir),prev=items.get(root);
      if(prev){
        if(nativeId&&!prev.nativeId){prev.nativeId=nativeId;prev.alias=name}
        return;
      }
      items.set(root,{root,id:folder(root),group,name:name||path.basename(root)||root,nativeId,
        displayPath:root.startsWith(home+path.sep)?'~'+root.slice(home.length):root,
        active:root===active,pinned:favorites.includes(root)});
    }
    for(const dir of roots())insert(dir,viText("Current workspace"));
    for(const dir of favorites)insert(dir,viText("Favorites"));
    for(const dir of unique([active,...read('recentDirs'),...remote.map(t=>t.cwd)]))insert(dir,viText("Recent"));
    for(const dir of read('localDirs'))insert(dir,viText("Local folders"));
    for(const p of native)insert(p.roots[0].path,viText("Codex projects"),p.name,p.id);
    for(const p of native)for(const r of p.roots.slice(1))insert(r.path,viText("Codex projects"));
    return [...items.values()];
  }
  return {list,index,refresh,add,favorite,remember};
}
module.exports={directoryLibrary};
