'use strict';
const {viText}=require('./localization');
const {window,workspace,TextEditorRevealType,QuickPickItemKind,ThemeColor}=require('vscode');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const createInset=require('./editor-insets');
const {names,groups}=require('./inline-options');
function html(editor,docked){
  const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
  const chat=viText.html(read('chat.html'));
  const icons=chat.match(/<svg class="symbols"[\s\S]*?<\/svg>/)[0];
  const composer=chat.split('<!-- inline-composer -->')[1].split('<!-- /inline-composer -->')[0];
  const nonce=crypto.randomBytes(20).toString('hex');
  // The zone also covers the area underneath Monaco's minimap.
  const map=workspace.getConfiguration('editor',editor.document);
  const gutter=map.get('minimap.enabled',true)?'clamp(45px,var(--map-width,17vw),140px)':'0px';
  const left=map.get('minimap.side')==='left';
  return `<!doctype html><html lang="${viText.locale}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'">
<style nonce="${nonce}">${read('media/style.css')}
body{width:var(--visible,100vw);margin-left:var(--offset,0px);--pad:${gutter};--left:${left?'var(--pad)':'0px'};padding:6px 10px 6px calc(10px + var(--left));padding-right:calc(10px + var(--pad) - var(--left));background:var(--vscode-editor-background);align-items:flex-start}
.composer{container-type:inline-size;width:min(100%,680px);height:100%;display:flex;flex-direction:column}
textarea{min-height:0;max-height:none;flex:1}
body{justify-content:flex-end}

#picker{inset:auto auto 42px calc(10px + var(--offset,0px) + var(--left) + min(680px,var(--visible,100vw) - 20px - var(--pad)) - var(--menu-width));--menu-width:min(245px,var(--visible,100vw) - 20px - var(--pad));width:var(--menu-width);max-height:calc(100vh - 49px)}
#picker.access{bottom:4px;left:calc(10px + var(--offset,0px) + var(--left));max-height:calc(100vh - 8px)}
#options button{overflow-wrap:anywhere}
#options span{min-width:0}
#options button:focus-visible{background:var(--soft)}
#files{flex-wrap:nowrap;overflow:auto;max-height:25px}
#files .chip{flex:none;cursor:pointer}
#accessSlot{min-width:0}
#modelPicker{flex-shrink:1}
#modelText{min-width:0}
@container(max-width:300px){
  .bar #attach{width:18px}
  .bar button:not(#go){padding:0 2px;gap:2px}
  .bar{gap:2px}
  #tierText{font-size:0}
  #tierText:not(:empty)::before{content:"ϟ";font-size:15px}
}
@container(max-width:220px){.bar #attach{display:none}#modelPicker svg{display:none}}
html[data-session] body{--left:0px;--pad:0px;width:100%;padding:10px 14px;align-items:center;justify-content:flex-start;gap:8px;background:var(--vscode-panel-background,var(--surface))}
html[data-session] .composer{width:100%;max-width:980px;min-height:72px;flex:1;max-height:240px}
html[data-session] #picker.access{bottom:10px;left:14px}
#sourceBar{display:flex;align-items:center;gap:10px;width:min(100%,980px);font-size:12px;color:var(--muted)}
#sourceBar strong{font-weight:550;color:var(--ink);flex:none}
#sourceBar span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#sourceBar button{margin-left:auto;flex:none;font-size:17px;padding:0 6px}
@media(max-height:110px){#sourceBar{display:none}html[data-session] body{padding:4px 8px}}
</style></head><body>${icons}
${docked?'<div id="sourceBar"><strong>'+viText("ViChat · Ask about code")+'</strong><span></span><button title="'+viText("Close")+'" aria-label="'+viText("Close")+'">×</button></div>':''}
${composer}
<dialog id="picker" aria-label="${viText("Question settings")}"><div id="options"></div></dialog>
<script nonce="${nonce}">${viText.script()}</script><script nonce="${nonce}">${read('media/compose.js')}</script>
<script nonce="${nonce}">${read('media/inset.js')}</script></body></html>`;
}
function mount(s,line,api){
  const attachments=require('./attachments');
  const compact=Math.ceil(124/(s.editor.options.lineHeight||20));
  let zone,bindings=[],picker,busy=false;
  s.files=[];
  const send=m=>{if(api.alive())void zone.webview.postMessage(m)};
  const state=()=>({type:'state',keys:require('./keymap').read(workspace.getConfiguration('vichat')).inline,agent:names[s.provider],follow:s.source.previous?.question,model:s.prefs.modelName||s.prefs.model,
    effort:s.prefs.effortName,speed:s.prefs.speedName,access:s.access,label:s.source.label,files:s.files.map(attachments.info)});
  function stop(){
    picker?.hide();
    bindings.forEach(d=>d.dispose());bindings=[];
    zone?.dispose();
  }
  function reveal(){
    const doc=s.source.doc;
    if(api.alive()&&window.activeTextEditor===s.editor&&line<doc.lineCount)
      s.editor.revealRange(doc.lineAt(Math.max(0,line-2)).range,line<0?TextEditorRevealType.InCenter:TextEditorRevealType.AtTop);
  }
  function display(){
    let next;
    if(createInset)try{
      next=createInset(s.editor,line,compact,{enableScripts:true,localResourceRoots:[]});
    }catch{
      // Some hosts expose the proposal but reject creating an inset.
    }
    next??=api.openPanel();
    const markup=html(s.editor,next.docked);
    zone=s.inset=s.thread=next;
    bindings=[zone.onDidDispose(api.close),zone.webview.onDidReceiveMessage(m=>{
      if(next!==zone||!api.alive())return;
      receive(m).catch(e=>window.showErrorMessage('ViChat · '+e.message));
    })];
    reveal();
    zone.webview.html=markup;
  }
  async function options(){
    // A webview cannot extend outside its frame. Keep the composer mounted,
    // and let the workbench draw its searchable picker over the editor.
    const q=picker=window.createQuickPick();
    const ctl=new AbortController();
    q.title=viText("ViChat · Ask about code");
    q.placeholder=viText("Search agents, models, reasoning effort or speed");
    q.matchOnDescription=true;
    function populate(){
      const items=[];
      for(const group of groups(s,s.catalog)){
        if(!group.rows.length)continue;
        items.push({kind:QuickPickItemKind.Separator,label:group.title});
        for(const row of group.rows)items.push({
          label:row.label,description:[row.id===group.active?viText("✓ Current"):'',group.title,row.description].filter(Boolean).join(' · '),
          row,group
        });
      }
      q.items=items;
    }
    // In an empty search box, preserve the Vim movement keys from the inline menu.
    let active;
    q.onDidChangeActive(([item])=>{if(!q.value&&item)active=item});
    q.onDidChangeValue(value=>{
      if(value!=='j'&&value!=='k')return;
      const choices=q.items.filter(x=>x.row);
      const index=Math.max(0,choices.indexOf(active));
      q.value='';
      q.activeItems=[choices[(index+(value==='j'?1:-1)+choices.length)%choices.length]];
    });
    const selected=new Promise(resolve=>{
      q.onDidAccept(()=>{if(q.activeItems[0]){resolve(q.activeItems[0]);q.hide()}});
      q.onDidHide(()=>resolve(undefined));
    });
    const timer=setTimeout(()=>{
      if(picker!==q||!q.busy)return;
      q.busy=false;q.title=viText("Model lookup timed out. Reopen to retry.");ctl.abort();
    },20000);
    let choice;
    try{
      populate();q.busy=!s.catalog;q.show();
      if(!s.catalog)api.catalog(ctl.signal).then(c=>{
        if(picker!==q||ctl.signal.aborted||!api.alive())return;
        s.catalog=c;populate();
      }).catch(e=>{
        if(picker===q&&api.alive())q.title=ctl.signal.aborted?viText("Model lookup timed out. Reopen to retry."):viText("Could not load models · ")+e.message;
      }).finally(()=>{if(picker===q)q.busy=false});
      choice=await selected;
    }finally{
      picker=undefined;clearTimeout(timer);ctl.abort();q.dispose();
    }
    if(!choice||!api.alive()||window.activeTextEditor!==s.editor)return;
    const {row,group}=choice;
    let option=group.option;
    await api.choose(row.kind||group.kind,(_,rows)=>{
      const id=option&&rows.some(x=>x.id===option)?option:row.id;
      option=undefined;return rows.find(x=>x.id===id);
    });
  }
  function focus(){
    setTimeout(()=>{
      if(api.alive()&&window.activeTextEditor===s.editor&&!busy&&window.state.focused)send({type:'focus'});
    },160);
  }
  async function receive(m){
    if(!m||busy)return;
    if(m.type==='ready'){reveal();send(state());focus();return}
    if(m.type==='close')return api.close();
    busy=true;
    try{
      if(m.type==='submit'&&typeof m.text==='string')return await api.submit(m.text);
      if(m.type==='menu')await options();
      else if(m.type==='access')await api.choose('access',(_,rows)=>rows.find(x=>x.id===m.value));
      else if(m.type==='add'){
        const paths=await window.showOpenDialog({canSelectMany:true,canSelectFolders:false,openLabel:viText("Attach text or PDF")});
        for(const uri of paths||[]){
          if(!api.alive()||uri.scheme!=='file')continue;
          const file=await attachments.local(uri.fsPath);
          if(file.url)throw Error(viText("Inline questions accept text and PDF files. Use the sidebar for images."));
          attachments.add(s.files,file);
        }
      }else if(m.type==='remove')s.files=s.files.filter(x=>x.id!==m.id);
    }finally{
      busy=false;
      if(api.alive()){send(state());focus()}
    }
  }
  try{display()}catch(e){stop();throw e}
  const mark=window.createTextEditorDecorationType({backgroundColor:new ThemeColor('editor.selectionBackground')});
  s.editor.setDecorations(mark,[s.source.range]);
  const closed=workspace.onDidCloseTextDocument(d=>{if(d===s.source.doc)api.close()});
  s.dispose=()=>{closed.dispose();mark.dispose();stop()};
  return true;
}
module.exports={mount};
