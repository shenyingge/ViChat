'use strict';
const {viText}=require('./localization');
const path=require('node:path');
function projectIndex(native,folders,pins,workspace,current,history=[]){
  const items=[],byId=new Map(),paths=new Map(),sameRoots=new Map();
  function insert(id,name,roots,nativeId){
    const root=roots[0];
    if(!id||byId.has(id)||!root)return;
    name=name||path.basename(root)||root;
    // The first root is the project's own working folder. Secondary roots
    // may also be the primary folder of another project.
    const signature=JSON.stringify([root,roots.slice(1).sort()]);
    const duplicate=sameRoots.get(signature);
    if(duplicate){byId.set(id,duplicate);return}
    const entry={id,name,root,roots,nativeId};
    items.push(entry);byId.set(id,entry);sameRoots.set(signature,entry);
    if(!paths.has(root))paths.set(root,id);
  }
  for(const p of native){
    const roots=(p.roots||[]).map(r=>r.path).filter(x=>typeof x==='string'&&path.isAbsolute(x)).map(x=>path.resolve(x));
    insert(p.id,p.name,[...new Set(roots)],p.id);
  }
  // Only fill unclaimed directories after all primary roots are known.
  for(const p of items)for(const dir of p.roots.slice(1))if(!paths.has(dir))paths.set(dir,p.id);
  for(const folder of folders){
    const dir=path.resolve(folder);
    if(!paths.has(dir))insert('folder:'+dir,null,[dir]);
  }
  function match(t){
    if(byId.has(t.projectId))return byId.get(t.projectId).id;
    if(!t.cwd||!path.isAbsolute(t.cwd))return null;
    let dir=path.resolve(t.cwd);
    while(true){
      if(paths.has(dir))return paths.get(dir);
      const parent=path.dirname(dir);
      if(parent===dir)return null;
      dir=parent;
    }
  }
  // Preserve nested thread grouping. A local-only project still gets its own group.
  for(const dir of history)if(!match({cwd:dir}))insert('folder:'+dir,null,[dir]);
  for(const [dir,id] of paths)if(!byId.has('folder:'+dir))byId.set('folder:'+dir,byId.get(id));
  const active=match(typeof current==='string'?{cwd:current}:current||{}),local=match({cwd:workspace});
  const pinRank=new Map(),names=new Map();
  for(const id of pins){
    const canonical=byId.get(id)?.id;
    if(canonical&&!pinRank.has(canonical))pinRank.set(canonical,pinRank.size);
  }
  for(const p of items)names.set(p.name.toLowerCase(),(names.get(p.name.toLowerCase())||0)+1);
  for(const p of items){
    p.active=p.id===active;p.local=p.id===local;p.pinned=pinRank.has(p.id);
    if(names.get(p.name.toLowerCase())>1)p.label=p.name+' · '+path.basename(path.dirname(p.root));
  }
  const rank=p=>p.pinned?0:p.active?1:p.local?2:3;
  items.sort((a,b)=>rank(a)-rank(b)||(a.pinned?pinRank.get(a.id)-pinRank.get(b.id):0));
  return {items,byId,match};
}
async function projects(client){
  const all=[];let cursor;
  do{
    const r=await client.call('project/list',{limit:100,cursor});
    all.push(...r.data);cursor=r.nextCursor;
  }while(cursor);
  return all;
}

// The app server's cwd filter matches only exact paths. Match its lightweight
// index with the same project rules as the drawer, including nested folders.
// Expanded groups share pages. A new drawer request starts a fresh snapshot.
function threadIndex(client){
  const pages=new Map();
  function page(cursor){
    if(!pages.has(cursor)){
      const pending=client.call('thread/list',{sortKey:'updated_at',limit:100,useStateDbOnly:true,cursor})
        .catch(e=>{pages.delete(cursor);throw e});
      pages.set(cursor,pending);
    }
    return pages.get(cursor);
  }
  async function select(match,offset=0,limit=30){
    const data=[],ids=new Set(),seen=new Set();
    let cursor;
    do{
      if(seen.has(cursor))throw Error(viText("Repeated history cursor. Reopen the project."));
      seen.add(cursor);
      const result=await page(cursor);
      for(const t of result.data){
        if(!match(t)||ids.has(t.id))continue;
        ids.add(t.id);
        if(ids.size<=offset)continue;
        if(data.length===limit)return {data,next:offset+limit};
        data.push(t);
      }
      cursor=result.nextCursor;
    }while(cursor);
    return {data,next:null};
  }
  return {select};
}
module.exports={projectIndex,projects,threadIndex};
