'use strict';
const {viText}=require('./localization');
const v=require('vscode'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {window,workspace}=v;
const createInset=require('./editor-insets');
const {locateAll}=require('./inline-store');
const {names}=require('./inline-options');
const {openLink,localRef}=require('./navigation');
function markup(){
  const nonce=crypto.randomBytes(18).toString('hex');
  const read=f=>fs.readFileSync(path.join(__dirname,'media',f),'utf8');
  return `<!doctype html><html lang="${viText.locale}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'">
<style nonce="${nonce}">${read('style.css')}${read('code-history.css')}</style></head>
<body><section id="historyBox" tabindex="-1">
<div class="top"><button id="back" hidden title="${viText("Back to list (h)")}">←</button><strong id="name"></strong><span id="count"></span><button id="close" title="${viText("Close (Esc)")}">×</button></div>
<input id="filter" type="search" aria-label="${viText("Search this file’s answers")}" placeholder="${viText("Search questions and answers")}" hidden>
<div id="records" role="listbox" aria-label="${viText("File history")}"></div>
<div id="detail" hidden><div id="where"></div><h3 id="question"></h3><article id="answer"></article></div>
<div class="foot"><span id="keys"></span><button id="follow" hidden>${viText("Follow up (i)")}</button><button id="remove" hidden>${viText("Delete")}</button></div>
</section><script nonce="${nonce}">${viText.script()}</script><script nonce="${nonce}">${read('code-history.js')}</script></body></html>`;
}
function label(item,line){
  return 'L'+line+(item.lines>1?'–'+(line+item.lines-1):'');
}
function describe(item){
  const original=label(item,item.start+1),line=item.range?item.range.start.line+1:null;
  const span=line?label(item,line):viText("Original ")+original;
  const extra=!line?viText("Code not found · "):line===item.start+1?'':viText("Original ")+original+' · ';
  const meta=extra+names[item.provider]+' · '+new Date(item.time).toLocaleString(viText.locale,{hour12:false});
  return {id:item.id,question:item.question,answer:item.answer,span,line,meta};
}
function create(editor,db,api){
  const doc=editor.document,uri=doc.uri.toString(),original=editor.selection,origin=original.active.line;
  let zone,pending,timer,dead=false,items,current,range,config,selected,view={};
  const version=doc.version;
  let links=[];
  const subscriptions=[],mark=window.createTextEditorDecorationType({
    backgroundColor:new v.ThemeColor('editor.selectionBackground'),
    rangeBehavior:v.DecorationRangeBehavior.ClosedClosed
  });
  const valid=()=>!dead&&workspace.isTrusted&&!doc.isClosed&&window.activeTextEditor===editor;
  function release(slot){
    if(!slot)return;
    slot.events.forEach(x=>x.dispose());
    slot.inset.dispose();
  }
  function dispose(){
    if(dead)return;
    dead=true;clearTimeout(timer);release(pending);release(zone);mark.dispose();subscriptions.forEach(x=>x.dispose());api.close();
  }
  async function close(){
    if(valid()&&range&&editor.selection.start.isEqual(range.start)&&editor.selection.end.isEqual(range.end))
      editor.selection=new v.Selection(range.start,range.start);
    dispose();
    if(window.activeTextEditor===editor)await v.commands.executeCommand('workbench.action.focusActiveEditorGroup');
  }
  function locateRange(item,line){
    if(line===null)return;
    const start=new v.Position(line,item.column);
    const length=doc.eol===v.EndOfLine.CRLF?item.length+(item.newlines||0):item.length;
    return new v.Range(start,doc.positionAt(doc.offsetAt(start)+length));
  }
  function paint(){
    links=[];
    const detail=current?{...describe(current),html:render(current.answer)}:null;
    void zone.inset.webview.postMessage({name:path.basename(doc.fileName),view,selected,detail,
      keys:require('./keymap').read(workspace.getConfiguration('vichat')).file,
      items:detail?[]:items.map(describe)});
  }
  function show(item,redraw=true){
    selected=item?.id;
    // No search results: keep the input and its caret in place, clear only the preview.
    if(!item&&!redraw&&zone){
      release(pending);pending=null;
      if(range)editor.selection=new v.Selection(range.start,range.start);
      editor.setDecorations(mark,[]);range=undefined;
      return;
    }
    range=item?.range;
    editor.selection=range?new v.Selection(range.start,range.end):original;
    editor.setDecorations(mark,range?[range]:[]);
    // Insets are anchored after the preceding line. -1 maps to Monaco's
    // before-first-line view zone in Insiders.
    const at=(range?.start.line??origin)-1;
    const top=Math.max(0,at-1);
    const reveal=()=>editor.revealRange(doc.lineAt(top).range,at<0?v.TextEditorRevealType.InCenter:v.TextEditorRevealType.AtTop);
    if(pending?.at===at)return;
    release(pending);pending=null;
    if(zone?.inset.docked||zone?.at===at){
      reveal();
      if(redraw)paint();
      return;
    }
    // Select immediately. Wait for rapid keys to settle before replacing the focused frame.
    if(redraw)mount(at,reveal);
    else timer=setTimeout(()=>{
      if(!valid()||current)return;
      try{mount(at,reveal)}catch(e){dispose();window.showErrorMessage(viText("File history · ")+e.message)}
    },view.search?200:165);
  }
  function mount(at,reveal){
    // Inset anchors cannot move. Keep the previous list listening until its replacement is ready.
    let inset;
    if(createInset&&!api.panelOnly)try{
      inset=createInset(editor,at,config.height,{enableScripts:true,localResourceRoots:[]});
    }catch(error){
      if(!api.openPanel)throw error;
    }
    inset??=api.openPanel();
    const slot=pending={at,inset,events:[]};
    slot.events.push(inset.onDidDispose(dispose),inset.webview.onDidReceiveMessage(m=>{
      if(!valid())return;
      if(m.type==='ready'&&pending===slot){
        release(zone);zone=slot;pending=null;
        reveal();paint();return;
      }
      if(zone===slot)receive(m).catch(e=>window.showErrorMessage(viText("File history · ")+e.message));
    }));
    inset.webview.html=config.html;
  }
  function render(text){
    const md=require('./media/markdown-it.min.js')({html:false,breaks:true});
    // Allow local file URIs only as references. Never let the webview navigate
    // to a model-supplied URL or choose a path outside this rendered answer.
    const standard=md.validateLink.bind(md);
    md.validateLink=url=>/^file:\/\/\/(?!\/)/.test(url)||standard(url);
    // Some replies wrap before the destination or leave spaces unescaped.
    // Only repair literal local links after the normal Markdown rule fails.
    md.inline.ruler.after('link','wrapped_file',(state,silent)=>{
      if(state.src[state.pos]!=='['||state.linkLevel)return false;
      const m=state.src.slice(state.pos,state.posMax).match(/^\[([^\]\n]+)\][ \t]*(?:\n[ \t]*)?\((file:\/\/\/(?!\/)(?:[^()<>"\n]|\([^()\n]*\))+)\)/);
      if(!m)return false;
      if(!silent){
        state.push('link_open','a',1).attrSet('href',md.normalizeLink(m[2]));
        state.push('text','',0).content=m[1];
        state.push('link_close','a',-1);
      }
      state.pos+=m[0].length;
      return true;
    });
    md.renderer.rules.image=()=>'';
    let closing;
    md.renderer.rules.link_open=(tokens,i)=>{
      const url=tokens[i].attrGet('href')||'';
      closing='</span>';
      if(!url||url.length>4096||/^(?:#|\/\/)|[<>\r\n\0]/.test(url))return '<span>';
      const web=/^https?:\/\//i.test(url);
      if(!web&&!localRef(url))return '<span>';
      const id=links.push({url,web})-1;
      closing='</a>';
      return '<a href="#" data-path="'+id+'" title="'+md.utils.escapeHtml(url)+'">';
    };
    md.renderer.rules.link_close=()=>closing;
    return md.render(text);
  }
  async function list(){
    if(!items&&!(await load()))return;
    if(!valid())return;
    current=undefined;
    show(items.find(x=>x.id===selected)??items[0]);
  }
  async function receive(m){
    if(m.type==='link'&&current&&Number.isInteger(m.id)){
      const link=links[m.id];
      if(!link)return;
      if(link.web)return require('./browser').web(link.url);
      const active=()=>valid()&&links[m.id]===link;
      return openLink(link.url,m.label,path.dirname(doc.fileName),active,false,false,{editor,dispose});
    }
    if(m.type==='close')return close();
    if(m.type==='list')return list();
    if(!current&&(m.type==='preview'||m.type==='open')){
      const item=items.find(x=>x.id===m.id);
      if(!item&&m.type==='open')return;
      view=m.view;
      if(m.type==='preview'&&selected===item?.id)return;
      clearTimeout(timer);
      if(m.type==='open'){
        current=item;view.search=false;
      }
      show(item,!!current);return;
    }
    if(m.type==='remove'&&current?.id){
      const item=current;
      if(await window.showWarningMessage(viText("Delete this local question and answer?"),{modal:true},viText("Delete"))!==viText("Delete")||!valid()||current!==item)return;
      await db.remove(uri,item.id);
      if(!valid())return;
      if(items)items=items.filter(x=>x.id!==item.id);
      return list();
    }
    if(m.type==='follow'&&current&&range){
      const item=current,r=item.range;
      if(!r)return;
      await close();
      if(window.activeTextEditor===editor)await api.follow(item,r);
    }
  }
  async function load(){
    const records=await db.list(uri);
    if(!valid()||doc.version!==version)return dispose();
    const linesFound=records.length?await locateAll(records,doc.getText(),()=>!valid()||doc.version!==version):[];
    if(!valid()||doc.version!==version)return dispose();
    items=records;
    items.forEach((item,i)=>{item.range=locateRange(item,linesFound[i])});
    const near=x=>!!x.range&&origin>=x.range.start.line&&origin<x.range.start.line+x.lines;
    items.sort((a,b)=>Number(near(b))-Number(near(a)));
    return true;
  }
  async function open(initial){
    if(!initial&&!(await load()))return;
    if(!valid()){dispose();return true}
    if(api.inlineAnswer||(!createInset&&!api.openPanel)){
      dispose();return fallback();
    }
    const lines=editor.visibleRanges.reduce((n,r)=>n+r.end.line-r.start.line,0);
    // When the whole file fits, visibleRanges counts source lines, not viewport space.
    // Leave room for the header, question, answer and controls even in a one-line file.
    const fits=editor.visibleRanges.some(r=>r.start.line===0&&r.end.line===doc.lineCount-1);
    const minimum=fits?Math.ceil(230/(editor.options.lineHeight||20)):6;
    const height=Math.max(6,Math.min(18,Math.max(minimum,Math.floor(lines*0.45))));
    config={height,html:markup()};
    subscriptions.push(workspace.onDidCloseTextDocument(d=>{if(d===doc)dispose()}),
      workspace.onDidChangeTextDocument(e=>{if(e.document===doc&&e.contentChanges.length)dispose()}),
      window.onDidChangeActiveTextEditor(e=>{if(e&&e!==editor)dispose()}));
    try{
      if(initial){current=initial;show(initial)}
      else await list();
      return true;
    }catch(e){
      dispose();
      if(!/proposal|proposed api/i.test(e.message))throw e;
      if(api.original)throw require('./src/chat/code-thread').originalUnavailable();
      if(initial)return false;
      await fallback();
    }
  }
  async function fallback(){
    if(!items.length)return window.showInformationMessage(viText("No saved answers for this file yet."));
    const options=items.map(item=>{
      const {span,question,meta}=describe(item);
      return {label:span+'  '+question,description:meta,item};
    });
    const preview=option=>{
      if(window.activeTextEditor!==editor||doc.version!==version)return;
      const r=option?.item.range;
      editor.selection=r?new v.Selection(r.start,r.end):original;
      editor.revealRange(r||original);
    };
    const choice=await require('./history-picker').chooseHistory(v,options,preview);
    const pick=choice?.row;
    const active=()=>workspace.isTrusted&&!doc.isClosed&&window.activeTextEditor===editor&&doc.version===version;
    if(!active())return;
    preview(pick);
    if(!pick)return;
    if(api.inlineAnswer&&pick.item.range)return api.inlineAnswer(pick.item,pick.item.range);
    if(choice.follow&&pick.item.range)return api.follow(pick.item,pick.item.range);
    const page=await workspace.openTextDocument({language:'markdown',content:pick.item.question+'\n\n'+pick.item.answer});
    if(active())await window.showTextDocument(page,{preview:true});
  }
  return {open,dispose};
}
module.exports={create};
