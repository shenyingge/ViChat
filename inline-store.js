'use strict';
const {viText}=require('./localization');
const fs=require('node:fs/promises'),path=require('node:path');
const {hash:digestHex,randomUUID}=require('node:crypto');
const hash=value=>digestHex('sha256',value,'hex');
const valid=/^\d{13}-[a-f0-9-]{36}\.json$/;
const normalize=text=>text.replace(/\r\n/g,'\n');

function validAnswer(item){
  return item&&typeof item.question==='string'&&typeof item.answer==='string'&&
          Number.isSafeInteger(item.start)&&item.start>=0&&Number.isSafeInteger(item.column)&&item.column>=0&&
          Number.isSafeInteger(item.length)&&item.length>0&&item.length<=24000&&
          Number.isSafeInteger(item.lines)&&item.lines>=1&&item.lines<=item.length+1&&
          (item.newlines===undefined||(Number.isSafeInteger(item.newlines)&&item.newlines>=0&&item.newlines<=item.length))&&
          Number.isSafeInteger(item.time)&&['codex','cursor','antigravity'].includes(item.provider)&&
          /^[a-f0-9]{64}$/.test(item.prefix)&&/^[a-f0-9]{64}$/.test(item.digest);
}

// A file gets its own directory. Separate immutable entries avoid a read-modify-write
// race between windows. Store no selected source, synthesized prompts or attachments.
function store(root){
  const dir=uri=>path.join(root,'inline-answers',hash(uri));
  async function ids(uri){
    try{return (await fs.readdir(dir(uri))).filter(x=>valid.test(x)).sort().reverse()}
    catch(e){if(e.code==='ENOENT')return [];throw e}
  }
  async function remove(uri,id){
    if(!valid.test(id))throw Error(viText("Invalid history entry."));
    await fs.rm(path.join(dir(uri),id),{force:true});
  }
  async function save(uri,{question,answer,provider,code,start,column}){
    const text=normalize(code),time=Date.now(),id=time+'-'+randomUUID()+'.json';
    const data={question,answer,provider,time,start,column,newlines:text.split("\n").length-1,length:text.length,
      prefix:hash(text.slice(0,64)),lines:text.replace(/\n$/,'').split('\n').length,digest:hash(text)};
    const folder=dir(uri),dest=path.join(folder,id);
    await fs.mkdir(folder,{recursive:true,mode:0o700});
    const temporary=dest+'.tmp';
    try{
      await fs.writeFile(temporary,JSON.stringify(data),{flag:'wx',mode:0o600});
      await fs.rename(temporary,dest);
    }catch(error){
      if(error.code!=='EEXIST')await fs.rm(temporary,{force:true}).catch(()=>{});
      throw error;
    }
    for(const old of (await ids(uri)).slice(100))await remove(uri,old);
    return {...data,id};
  }
  async function list(uri){
    const records=[];
    for(const id of (await ids(uri)).slice(0,100)){
      try{
        const item=JSON.parse(await fs.readFile(path.join(dir(uri),id),'utf8'));
        if(validAnswer(item))
          records.push({...item,id});
      }catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e}
    }
    return records;
  }
  return {save,list,remove};
}
// Resolve list labels and previews against one immutable document snapshot.
async function locateAll(items,source,cancelled=()=>false){
  const text=normalize(source),starts=[0],results=items.map(()=>null),groups=new Map();
  if(!items.length||cancelled())return results;
  // Large documents only need offsets up to the last original selection.
  const maxLine=text.length>4000000?Math.max(...items.map(item=>item.start))+1:Infinity;
  for(let i=text.indexOf('\n');i!==-1&&starts.length<=maxLine;i=text.indexOf('\n',i+1))starts.push(i+1);
  const lineEnd=line=>(starts[line+1]??(text.length+1))-1;
  items.forEach(({start,column,length,digest,prefix},i)=>{
    const at=starts[start]+column;
    if(at<=lineEnd(start)&&hash(text.slice(at,at+length))===digest){
      results[i]=start;return;
    }
    if(text.length>4000000||start>=50000)return;
    // Entries with the same column and prefix length share the scan.
    const size=Math.min(length,64),key=column+':'+size;
    if(!groups.has(key))groups.set(key,{column,size,buckets:new Map()});
    const {buckets}=groups.get(key);
    if(!buckets.has(prefix))buckets.set(prefix,[]);
    buckets.get(prefix).push(i);
  });
  let work=0;
  for(const {column,size,buckets} of groups.values()){
    for(let line=0;line<starts.length&&line<=50000;line++){
      if(++work%2048===0){
        await new Promise(resolve=>setImmediate(resolve));
        if(cancelled())return results.map(line=>line===-1?null:line);
      }
      const at=starts[line]+column;
      if(at>lineEnd(line)||at+size>text.length)continue;
      const prefix=hash(text.slice(at,at+size));
      const hits=buckets.get(prefix);
      if(!hits)continue;
      for(const i of hits){
        const {length,digest}=items[i];
        if(results[i]===-1||(length===size?prefix:hash(text.slice(at,at+length)))!==digest)continue;
        results[i]=results[i]===null?line:-1;
      }
    }
  }
  return results.map(line=>line===-1?null:line);
}
module.exports={store,locateAll,validAnswer};
