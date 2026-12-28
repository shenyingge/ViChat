'use strict';
const {viText}=require('../localization');
module.exports = (v,ctx) => {
  const win=v.window, exec=(...args)=>v.commands.executeCommand(...args);
  const run=(...commands)=>exec('runCommands',{commands});
  const focus='multiDiffEditor.focusFileList';
  const active=()=>win.tabGroups.activeTabGroup.activeTab;
  const bar=win.createStatusBarItem(v.StatusBarAlignment.Left,101);
  bar.text=viText("$(book) Browse  ·  j/k Scroll  ·  Enter Back to code");
  let session;
  function stop() {
    if(!session) return;
    session=undefined;
    bar.hide();
    return exec('setContext','vichat.reader.commitBrowsing',false);
  }
  function valid(s) {return session===s && s.tab===active() && win.state.focused;}
  async function start(left) {
    const s=session={tab:active(),left,revision:0,busy:false,queued:0};
    await exec('setContext','vichat.reader.commitBrowsing',true);
    if(!valid(s)) return stop();
    await exec(focus);
    if(valid(s)) bar.show();
  }
  async function move(s,direction) {
    if(s.busy){s.queued=Math.max(-5,Math.min(5,s.queued+direction));return;}
    s.busy=true;
    try{
      const rev=s.revision;
      await exec('editorScroll',{to:direction>0?'down':'up',by:'wrappedLine',value:4,revealCursor:false});
      // Allow the smooth scroll to produce a visible-range event before testing the edge.
      await new Promise(r=>setTimeout(r,85));
      if(valid(s) && rev===s.revision){
        await run(focus,direction>0?'list.focusDown':'list.focusUp','list.select',focus);
        s.left=false;
        s.queued=0;
      }
    }finally{s.busy=false;}
    if(valid(s)&&s.queued){const next=Math.sign(s.queued);s.queued-=next;await move(s,next);}
  }
  async function browse(action) {
    if(action==='start'||action==='startLeft')return start(action==='startLeft');
    const s=session;
    if(!s||!valid(s))return stop();
    if(action==='code'){
      await stop();
      await run(focus,'list.select');
      const side=win.activeTextEditor?.document.uri;
      if (s.left || side?.scheme==='inmemory' && side.path.startsWith('/synthetic/')) {
        await exec('diffEditor.switchSide');
        await new Promise(r=>setTimeout(r,35));
      }
      if(active()!==s.tab || !win.state.focused) return;
      const e=win.activeTextEditor;
      if(e && e.visibleRanges.length && !e.visibleRanges.some(r=>r.contains(e.selection.active)))
        await exec('cursorMove',{to:'viewPortCenter'});
    }else if(action==='down'||action==='up')await move(s,action==='down'?1:-1);
  }
  ctx.subscriptions.push(bar,
    win.onDidChangeTextEditorVisibleRanges(e=>{
      if(session && session.tab===active() && win.visibleTextEditors.includes(e.textEditor))session.revision++;
    }),
    win.tabGroups.onDidChangeTabs(()=>{if(session&&session.tab!==active())stop();}),
    win.tabGroups.onDidChangeTabGroups(()=>{if(session&&session.tab!==active())stop();}),
    win.onDidChangeWindowState(state=>{if(!state.focused)stop();}),
    win.onDidChangeTextEditorSelection(e=>{if(e.kind===v.TextEditorSelectionChangeKind.Mouse)stop();})
  );
  return async action=>{
    try{await browse(action);}catch(e){await stop();throw e;}
  };
};
