'use strict';
const {viText}=require('./localization');
const changes=new (require('node:events').EventEmitter)();
let native={};
function setNative(values){
  if(require('node:util').isDeepStrictEqual(values,native))return;
  native=values;
  changes.emit('update');
}
function onKeys(callback){
  changes.on('update',callback);
  return {dispose:()=>changes.off('update',callback)};
}
const schema=require('./package.json').contributes.configuration.properties;
const sections=[
  ['editor',viText("Code editor · Neovim"),[
    ['ask',viText("Ask about selection or current line"),'Space a q'],['fileHistory',viText("Answer history for current file"),'Space a h'],
    ['focus',viText("Focus ViChat sidebar"),'Space a a'],['select',viText("Switch conversations"),'Space a s'],['chat',viText("Focus chat (alternate)"),'Space a c']
  ]],
  ['inline',viText("Inline question"),[
    ['menu',viText("Agent, model and reasoning settings"),'Alt+M'],['send',viText("Send question"),'Enter']
  ]],
  ['file',viText("Answer history"),[
    ['next',viText("Preview next answer"),'j'],['previous',viText("Preview previous answer"),'k'],
    ['find',viText("Search this file’s answers"),'/'],['open',viText("Expand answer"),'Enter'],['back',viText("Back to list"),'h'],['follow',viText("Follow up"),'i'],
    ['first',viText("Start of answer"),'g'],['last',viText("End of answer"),'G']
  ]],
  ['keys',viText("Sidebar · Reading mode"),[
    ['recent',viText("Recent conversations"),'Space Space'],['history',viText("Search chats"),'Space h'],['projects',viText("Switch project"),'Space p'],
    ['agent',viText("Choose agent"),'a'],['input',viText("Resume typing"),'i'],['source',viText("Go to source"),'gf'],['definition',viText("Go to source (alternate)"),'gd']
  ]],
  ['keys',viText("Chat and preview"),[
    ['down',viText("Scroll down"),'j'],['up',viText("Scroll up"),'k'],['pageDown',viText("Page down"),'d'],['pageUp',viText("Page up"),'u'],
    ['bottom',viText("Go to bottom"),'G'],['hints',viText("Show link hints"),'f']
  ]]
];
const entries=sections.flatMap(([group,title,rows])=>rows.map(([id,name,def])=>({group,title,id,name,def})));
const shared=sections.at(-1)[2].map(([id])=>id);
function parse({id,group},raw){
  if(typeof raw!=='string')return '';
  const s=raw.trim();
  if(group==='editor')return /^Space [a-zA-Z]( [a-zA-Z])?$/.test(s)?' '+s.slice(6).replace(' ',''):'';
  if(group==='inline')return (id==='menu'?/^Alt\+[A-Z]$/:/^(Ctrl\+|Cmd\+)?Enter$/).test(s)?s:'';
  if(group==='file')return /^[a-zA-Z/]$/.test(s)||id==='open'&&s==='Enter'?s:'';
  if(shared.includes(id))return /^[a-zA-Z]$/.test(s)&&!'ghlinN'.includes(s)?s:'';
  if(/^[a-zA-Z]{1,2}$/.test(s))return s;
  const m=/^space\s+(space|[a-z])$/i.exec(s);
  return m?' '+(m[1].length===1?m[1]:' '):'';
}
function resolve(values={}){
  const result={keys:{},file:{},editor:{},inline:{},problem:''};
  const reserved={keys:{gg:viText("Top")},editor:{' s':'Flash',' m':viText("Markdown preview"),' pr':viText("Markdown preview")},file:{},inline:{}};
  for(const entry of entries){
    const {id,group,name,def}=entry;
    if(values[id]===null){result[group][id]='';continue}
    const key=parse(entry,Object.hasOwn(values,id)?values[id]:def);
    let problem=key?'':name+viText(" uses an invalid or reserved shortcut.");
    if(key)for(const [other,action] of Object.entries(reserved[group])){
      if(key.startsWith(other)||other.startsWith(key)){
        problem=name+viText(" conflicts with “")+action+viText("” or shares its prefix.");break;
      }
    }
    if(problem){
      // Keep unrelated UI scopes active when the native editor accepts an unsupported key.
      const rest={...values};
      for(const action of entries)if(action.group===group&&rest[action.id]!==null)delete rest[action.id];
      return {...resolve(rest),problem};
    }
    reserved[group][key]=name;
    result[group][id]=key;
  }
  return result;
}
function read(config){
  const get=(k,d)=>config?.get(k,d)??d;
  const values={...get('shortcuts',{})};
  // Keep individual overrides from earlier versions.
  for(const {id} of entries)values[id]??=get('shortcuts.'+id,undefined);
  for(const id of Object.keys(values))if(values[id]===undefined)delete values[id];
  const result=resolve({...values,...native});
  for(const [name,spec] of Object.entries(schema)){
    const [,group,id]=name.split('.');
    if(group!=='reading')continue;
    const n=get('reading.'+id,spec.default);
    const ok=spec.type==='boolean'?typeof n==='boolean':Number.isInteger(n)&&n>=spec.minimum&&n<=spec.maximum;
    result[id]=ok?n:spec.default;
  }
  return result;
}
function preview({keys,scrollStep,pagePercent,sequenceTimeout,smoothScroll}){
  return {labels:viText.reader,keys:Object.fromEntries(shared.map(k=>[k,keys[k]])),scrollStep,pagePercent,sequenceTimeout,smoothScroll};
}
// Native Markdown previews have their own webview. Supply only validated reading
// preferences, never chat state. Leave Markdown exports and inline renders alone.
function extendMarkdownIt(md,current){
  const render=md.renderer.render;
  md.renderer.render=function(tokens,options,env){
    const body=render.call(this,tokens,options,env);
    if(!env?.resourceProvider||!env.currentDocument)return body;
    const data=encodeURIComponent(JSON.stringify(preview(current())));
    return '<span hidden aria-hidden="true" data-vichat-keys="'+data+'"></span>'+body;
  };
  return md;
}
module.exports={setNative,onKeys,read,resolve,entries,preview,extendMarkdownIt};
