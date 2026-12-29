'use strict';
const {viText}=require('../../localization');
const keymap=require('../../keymap');
const v=require('vscode'), path=require('node:path'), fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const providers=require('../providers'),{openLink}=require('../../navigation');
const {window,workspace}=v;
const {changeOptions}=require('./remote-options');
const {viewState}=require('./view-state');

function title(t){
  const raw=require('../../questions').display(String(t.name||t.preview||'Codex'));
  const {question,files}=require('../../attachments').unpack(raw.trimEnd());
  const text=question||files?.map(f=>f.name).join(viText.locale==='en'?', ':'、')||'Codex';
  return text.replace(/\s+/g,' ').slice(0,70);
}
function activateChat(ctx,preferences,changed){
  let panel,current,ready=false,serial=0,closed=false;
  // Draft identifiers never leave this window.
  let visits=ctx.workspaceState.get('vichat.visits',[]);
  const browser=require('../../browser');
  ctx.subscriptions.push(browser);
  const sessions=new Map(),requests=new Map();
  require('../sessions/backup-commands').register(v,ctx,()=>[...sessions.values()].some(s=>s.pending||s.picking));
  const client=providers.reader((method,data)=>{
    if(method==='disconnected'){
      if(!data.threadId){
        for(const s of sessions.values())if(s.externalBusy){s.externalBusy=false;draw(s)}
        return;
      }
      for(const [id,r] of requests)if(r.s.id===data.threadId)requests.delete(id);
    }
    if(method==='account/rateLimits/updated'||method==='account/updated')usage.changed(method==='account/updated');
    if(method==='thread/status/changed'){
      const s=[...sessions.values()].find(x=>x.id===data.threadId);
      if(s){
        s.externalBusy=data.status?.type==='active';
        if(s===current&&!s.pending){draw(s);return}
      }
      post({type:'running',id:s?.key||data.threadId,threadId:data.threadId,busy:!!s?.pending||data.status?.type==='active'});
    }
    if(method==='serverRequest/resolved'){
      const r=requests.get(data.requestId);
      requests.delete(data.requestId);
      if(r)draw(r.s);
    }
    if(!closed)for(const s of sessions.values())if(s.pending)s.notify(method,data);
  });
  const settings=()=>workspace.getConfiguration('vichat');
  const queueMode=()=>settings().get('followUpQueueMode')==='steer'?'steer':'queue';
  function enterMode(){
    const mode=settings().get('composerEnterBehavior');
    return ['cmdIfMultiline','cmdAlways'].includes(mode)?mode:'enter';
  }
  const defaultAccess=()=>{
    const val=settings().get('defaultAccess','read');
    return Object.hasOwn(require('../../settings').modes,val)?val:'read';
  };
  const confirmFullAccess=()=>settings().get('confirmFullAccess',true)!==false;
  const modelMemory=require('../../model-memory').modelMemory(ctx.globalState,msg=>window.showWarningMessage('vichat · '+msg));
  const composer=require('../../composer').setup(client,sessions,draw,s=>!closed&&workspace.isTrusted&&s===current&&panel?.visible,confirmFullAccess,window,()=>serial);
  const error=e=>{window.showErrorMessage('vichat · '+e.message)};
  const post=data=>ready&&panel?.webview.postMessage(data);
  const shortcutSettings=()=>v.commands.executeCommand('workbench.action.openGlobalKeybindings','vichat.bind.');
  ctx.subscriptions.push(v.commands.registerCommand('vichat.editorKeys',()=>preferences().editor));
  const generalSettings=()=>v.commands.executeCommand('workbench.action.openSettings','@ext:'+ctx.extension.id);
  let lastProblem='';
  function publishKeys(){
    const prefs=preferences();
    post({type:'keymap',prefs});
    if(prefs.problem&&prefs.problem!==lastProblem){
      Promise.resolve(window.showWarningMessage('vichat · '+prefs.problem+viText(" Using default shortcuts for this group."),viText("Open settings")))
        .then(action=>{if(action===viText("Open settings"))return shortcutSettings()}).catch(error);
    }
    lastProblem=prefs.problem;
  }
  const projectDir=()=>require('../../project').projectDirectory(v,ctx.globalStorageUri);
  const {agents}=require('../../acp');
  const modeMemory=require('../../project-mode').modeMemory(ctx.globalState,()=>workspace.isTrusted===true);
  const {list:remoteIndex,save:saveRemote}=require('../sessions/index-store').createIndex(
    ctx.globalStorageUri.fsPath,ctx.globalState,
    ()=>window.showWarningMessage(viText("ViChat · Could not read or save part of the CLI session index.")));
  const state={
    get panel(){return panel},get current(){return current},get serial(){return serial},
    get closed(){return closed},get visits(){return visits}
  };
  const {confirmCursorTrust,approveRemote}=require('./permissions').remotePermissions(v,modeMemory,state);
  require('../../inline').register(ctx,()=>current,confirmCursorTrust);
  let picker;
  const directory=require('../../directories').directoryLibrary(ctx.globalState,workspace,client);
  let openHistory=false;
  const {history,projectRows,choices,recent,project}=require('./history').createHistory({
    state,client,directory,remoteIndex,settings,projectDir,sessions,title,post
  });
  function renderDirectories(view){
    if(closed||picker!==view||view.session!==current||!panel?.visible)return;
    const items=directory.list(current,remoteIndex());
    view.allowed=new Map(items.map(p=>[p.id,p]));
    post({type:'directories',request:view.request,key:current.key,agent:current.agentName||'Codex',items});
  }
  async function directoryAction(m){
    if(!current||current.key!==m.key||!panel?.visible)return;
    if(m.type==='directories'){
      const view=picker={session:current,request:m.request};
      renderDirectories(view);
      await directory.refresh();
      renderDirectories(view);
      return;
    }
    const view=picker;
    if(!view||view.session!==current||view.request!==m.request)return;
    if(m.type==='closeDirectories'){picker=null;return}
    const item=view.allowed.get(m.id);
    if(m.type==='favoriteDirectory'){
      if(!item)return;
      await directory.favorite(item.root,m.value===true);renderDirectories(view);return;
    }
    if(view.selecting||(!item&&m.type!=='addProject'))return;
    view.selecting=true;
    const token=++serial;
    try{
      let target=item;
      if(m.type==='addProject'){
        const pick=await window.showOpenDialog({canSelectFiles:false,canSelectFolders:true,canSelectMany:false,
          title:viText("Add a local folder to ViChat"),openLabel:viText("Add and switch")});
        if(picker!==view||!pick?.length||pick[0].scheme!=='file'||token!==serial)return;
        const root=path.resolve(pick[0].fsPath);
        await directory.add(root);
        target=directory.list(current,remoteIndex()).find(x=>x.root===root);
      }
      if(!target||picker!==view||view.session!==current||token!==serial)return;
      if(target.active){
        post({type:'directorySelected',request:m.request,key:current.key});
        picker=null;return;
      }
      await startIn(target.root,target.nativeId,token,view);
    }catch(e){
      if(picker===view)post({type:'directoryError',request:m.request,key:current.key,error:e.message});
    }finally{view.selecting=false}
  }
  // Only forget the old importer pointer. Never touch the user's export files.
  if(ctx.globalState.get('vichat.chatgptExports'))ctx.globalState.update('vichat.chatgptExports',undefined);
  function remember(s){
    if(s===current){
      void Promise.resolve(directory.remember(s.cwd)).catch(error);
      const id=s.id||s.key;
      visits=[id,...visits.filter(k=>k!==id&&k!==s.key)].slice(0,16);
      if(s.id)void ctx.workspaceState.update('vichat.visits',visits.filter(k=>!sessions.has(k)));
    }
    if(s.id&&settings().get('restoreLastChat',true)&&s===current)
      ctx.workspaceState.update('vichat.last',s.id);
  }
  const usage=require('../../usage').usage(client,post,()=>ready&&panel?.visible);
  const quotas=require('../../quotas').quotas(post,()=>ready&&panel?.visible&&current?.remote);
  ctx.subscriptions.push(usage,quotas);
  client.ask=(params,id,reply)=>{
    const s=[...sessions.values()].find(s=>s.id===params.threadId&&s.pending&&(!s.pending.id||s.pending.id===params.turnId));
    if(!s||!Array.isArray(params.questions))return reply({error:{code:-32602,message:'No matching active turn'}});
    requests.set(id,{id,questions:params.questions,s,reply});
    draw(s);
    if(current!==s||!panel?.visible)window.showInformationMessage(viText("Codex is waiting for a reply · ")+s.label,viText("View")).then(a=>{if(a&&requests.has(id))show(s).catch(error)});
  };
  function draw(s,reason,edit=true){
    if(!s)return;
    if(!s.pending)for(const [id,r] of requests)if(r.s===s){
      requests.delete(id);
      try{r.reply({error:{code:-32000,message:'Turn ended'}})}catch{}
    }
    const running=!!s.pending||!!s.externalBusy;
    if(s.wasBusy!==running){
      s.wasBusy=running;
      post({type:'running',id:s.key,threadId:s.id,busy:s.wasBusy});
      if(reason==='done'||reason==='failed'||reason==='recalled'){
        if(!s.remote)usage.changed();
        else if(s===current&&panel?.visible)void quotas.refresh();
      }
    }
    if(reason==='attached'&&!s.remote)void modelMemory.remember(s);
    if(reason==='attached'||reason==='switch'||reason==='restored')remember(s);
    if(s.remote&&s!==current&&!s.pending&&!s.picking&&!s.followups.items.length)s.close();
    if(s!==current||!ready)return;
    post(viewState(s,reason,edit,{requests,modeMemory,confirmFullAccess,enterMode,queueMode}));
    if(reason==='disconnected'&&!s.deliveryUnknown)error(Error(viText("Connection lost. Check whether the message was sent.")));
  }
  function pruneSessions(){
    if(sessions.size<=40)return;
    for(const [k,x] of sessions){
      if(sessions.size<=30)break;
      if(x===current||x.pending||x.externalBusy||x.picking||x.draft||x.files.length||x.followups.items.length)continue;
      if([...requests.values()].some(r=>r.s===x))continue;
      x.close?.();sessions.delete(k);visits=visits.filter(id=>id!==k);
    }
  }
  function make(t){
    pruneSessions();
    const key=randomUUID();
    const s=providers.session(t.remote?t.provider:'codex',{...t,label:title(t)},{
      client,draw,save:saveRemote,approve:approveRemote,trust:confirmCursorTrust,
      warn:msg=>window.showWarningMessage('vichat · '+msg),confirmFull:confirmFullAccess
    });
    s.modelMemory=modelMemory;
    if(s.remote)s.modeMemory=modeMemory;
    else s.confirmFull=confirmFullAccess;
    modelMemory.initialize(s,defaultAccess());
    s.key=key;s.isNew=!s.id;sessions.set(key,s);return s;
  }
  async function confirmAnswer(s,p){
    if(p.options.access==='full'&&!s.fullConfirmed&&confirmFullAccess()){
      const action=viText("Submit answer");
      const yes=await window.showWarningMessage(viText("Send this answer to a task with full access?"),
        {modal:true,detail:s.cwd+viText("\nYour answer will immediately steer the active task.")},action);
      if(yes!==action)return false;
    }
    return current===s&&panel?.visible;
  }
  async function receive(m){
    if(!m||!panel)return;
    if(m.type==='ready'){ready=true;publishKeys();if(current?.remote)void quotas.refresh();else usage.read();draw(current,'open');if(openHistory){post({type:'openHistory'});openHistory=false}return}
    if(m.type==='refreshUsage'||m.type==='readUsage'){
      if(current?.remote)return quotas.refresh(m.type==='refreshUsage');
      return usage.read(m.type==='refreshUsage');
    }
    if(['directories','chooseDirectory','favoriteDirectory','closeDirectories','addProject'].includes(m.type))return directoryAction(m);
    if(m.type==='newInProject'&&m.key===current?.key)return inProject(m.id);
    if(m.type==='projectRows')return projectRows(m);
    if(m.type==='pin'&&project(m.id)){
      await directory.favorite(project(m.id).root,m.value===true);
      return history({key:current?.key});
    }
    if(m.type==='vichatSettings')return generalSettings();
    if(m.type==='shortcutSettings')return shortcutSettings();
    if(m.type==='history')return history(m);
    if(m.type==='resume')return resume(m);
    if(!current){
      if(m.type==='new')return start();
      if(m.type==='select')return select();
      if(m.type==='left')return v.commands.executeCommand('workbench.action.focusActiveEditorGroup');
      return;
    }
    const s=current;
    if(!s||m.key!==s.key)return;
    if(m.type==='checkTools'&&panel.visible)return v.commands.executeCommand('vichat.checkTools');
    if(m.type==='cycleList')return cycleList(m);
    if(m.type==='cycleNames')return cycleNames(m);
    if(m.type==='cycleGo')return cycleGo(m);
    if(m.type==='agent'){
      const provider=m.value;
      if(!panel.visible||s.pending||s.picking||s.recovering||provider===(s.remote||'codex'))return;
      if(provider!=='codex'&&!Object.hasOwn(agents,provider))return;
      if(provider!=='codex'){
        const yes=await window.showWarningMessage(viText('Start {0} CLI?',agents[provider].name),
          {modal:true,detail:s.cwd+viText("\nThis CLI uses its own account, quota and permissions. It may read or modify the project. Existing chats, drafts and attachments stay behind.")},viText("Start separate chat"));
        if(yes!==viText("Start separate chat")||current!==s||!panel?.visible||s.pending||s.picking){draw(s);return}
      }
      ++serial;
      const nativeId=s.projectId||directory.list(s,remoteIndex()).find(d=>d.active)?.nativeId;
      return show(newChat(s.cwd,nativeId,provider));
    }
    if(s.remote){
      if(['asyncAnswer','retryWriter','forkWriter','tier','effort','access'].includes(m.type))return;
      if(m.type==='reloadModels'&&!s.pending)return s.connect();
      if(['rememberCliMode','forgetCliMode','model','cliOption'].includes(m.type))
        return changeOptions(s,m,{state,window,modeMemory,draw});
      if(m.type==='sendQueued'&&s.pending)return;
    }
    if(s.deliveryUnknown&&['send','sendQueued','followup','asyncAnswer','revertQuestion'].includes(m.type)){
      draw(s,'failed');return;
    }
    if(m.type==='dismissConnection'&&!s.deliveryUnknown&&!s.writerBusy&&!s.recovering&&!s.remote){
      s.partialAnswer='';s.writerMessage='';draw(s);return;
    }
    if(s.recovering&&['send','sendQueued','followup','drop','attach','access','model','effort','tier'].includes(m.type))return;
    switch(m.type){
      case 'left':
        if(panel.visible)return v.commands.executeCommand('workbench.action.focusActiveEditorGroup');
        return;
      case 'asyncAnswer':
        if(!panel.visible)return;
        try{
          const accepted=await require('../../questions').submit(s,m,draw,(target,text)=>composer.submit(target,text,true),confirmAnswer);
          if(!accepted&&!s.pending?.sendingAnswers?.has(m.id))draw(s);
          post({type:'asyncResult',key:s.key,id:m.id,accepted:!!accepted});
        }catch(e){
          post({type:'asyncResult',key:s.key,id:m.id,accepted:false});throw e;
        }
        return;
      case 'answer':{
        const r=requests.get(m.id);
        if(!panel.visible||!r||r.s!==s||!s.pending)return;
        const answers=Object.create(null);
        if(!m.cancel)for(const q of r.questions){
          const value=m.values?.[q.id];if(typeof value!=='string'||!value.trim())return;
          answers[q.id]={answers:[value]};
        }
        requests.delete(m.id);r.reply({result:{answers}});draw(s);return;
      }
      case 'copy':
        if(panel.visible&&typeof m.text==='string')return v.env.clipboard.writeText(m.text);
        return;
      case 'external':if(panel.visible)return browser.web(m.url);return;
      case 'html':if(panel.visible)return browser.snippet(m.html,()=>current===s&&panel?.visible);return;
      case 'draftImage':{
        if(!panel.visible||s.pending||s.picking)return;
        const image=require('../../attachments').draftImage(s.files,m.id);
        if(image)post({type:'draftImage',key:s.key,...image});
        return;
      }
      case 'preview':{
        if(m.html&&!panel.visible)return;
        const value=await require('../../files').preview(m.target,s.cwd,!!m.html).catch(()=>null);
        if(s===current)post({type:'preview',key:s.key,target:m.target,html:!!m.html,value});
        return;
      }
      case 'retryWriter':case 'forkWriter':return recoverWriter(s,m.type==='forkWriter');
      case 'addContext':return add();
      case 'new':return start();
      case 'select':return select();
      case 'older':return s.load(true);
      case 'takeQueued':
        if(m.turn===s.revision&&!s.picking&&!s.recovering)return s.takeQueued(m.id);
        return;
      case 'recall':return s.recall(m.turn);
      case 'revertQuestion':case 'editQuestion':return editQuestion(s,m);
      case 'stop':return s.stop();
      case 'draft':if(typeof m.value==='string')s.draft=m.value;return;
      case 'removeQueued':return s.followups.remove(m.id);
      case 'sendQueued':return s.pending?s.followups.steer(m.id):s.followups.next(m.id);
      case 'followup':
        return s.followups.add(m.value,!s.remote&&(queueMode()!=='queue')!==!!m.invert,m.turn!==s.revision);
      case 'send':
        if(s.pending)return s.followups.add(m.value,false,true);
        return composer.submit(s,m.value);
      case 'model':case 'effort':case 'tier':case 'access':case 'attach':case 'remove':case 'drop':case 'reloadModels':
        return composer.handle(s,m);
      case 'jump':if(panel.visible)return openLink(m.target,m.label,s.cwd,()=>current===s&&panel?.visible,m.browser===true,m.image===true);return;
    }
  }
  async function editQuestion(s,m){
    const row=s.entries.at(-1);
    const valid=()=>panel?.visible&&current===s&&!s.pending&&!s.externalBusy&&
      s.revision===m.turn&&row?.id===m.id&&s.entries.at(-1)===row;
    if(!valid()||!row?.question||s.picking||s.recovering)return;
    if(m.type==='editQuestion'){
      s.takeText(row.question);draw(s,'recalled');return;
    }
    if(s.remote||!s.id||s.writerBusy)return;
    const action=viText("Withdraw and edit");
    s.picking=true;s.recovering=true;draw(s);
    let acquired=false,recalled=false;
    try{
      const yes=await window.showWarningMessage(viText("Withdraw the last turn in this chat?"),{
        modal:true,detail:viText("This removes the turn in every window. ViChat cannot restore it. The question returns to the composer. Reattach any files. Edits, commands and external actions are not undone.")},action);
      if(yes!==action||!valid())return;
      await client.attach(s.id,s.cwd,s.explicit?s.model:undefined);acquired=true;
      // Check again under the writer lock. Reverting an older turn would also
      // delete all later turns, including messages sent in another window.
      const latest=(await client.turns(s.id)).data[0];
      if(!valid()||latest?.id!==row.id||!['completed','interrupted','failed'].includes(latest.status)){
        s.writerMessage=viText("The chat changed elsewhere. Nothing was withdrawn. Review the latest messages.");return;
      }
      const result=await client.call('thread/revert',{threadId:s.id,beforeTurnId:row.id});
      if(result?.thread?.id!==s.id)throw Error(viText("Could not verify withdrawal. Refresh the chat."));
      s.revision++;s.entries.pop();s.updated=undefined;s.writerMessage='';
      s.takeText(row.question);recalled=true;
    }catch(e){
      if(e.code==='WRITER_BUSY')s.writerBusy=true;
      s.writerMessage=e.code==='WRITER_BUSY'?viText("Another window is using this chat. Nothing was withdrawn."):viText("Withdrawal unconfirmed. Refresh to check. ")+e.message;
    }finally{
      if(acquired)client.release(s.id);
      s.picking=false;s.recovering=false;draw(s,recalled?'recalled':undefined);
    }
  }
  // Resolve writer conflicts only on an explicit click. Never replay a turn here.
  async function recoverWriter(s,fork){
    if(!s.id||(fork&&(!s.writerBusy||s.deliveryUnknown))||s.pending||s.picking||s!==current||!panel?.visible)return;
    const token=++serial,previousMessage=s.writerMessage;
    s.picking=true;s.recovering=true;
    s.writerMessage=fork?viText("Copying conversation history…"):viText("Reconnecting…");
    draw(s);
    try{
      const latest=await client.turns(s.id);
      if(latest.data[0]?.status==='inProgress')throw Error(viText("The original chat is still generating a reply. Try later."));
      if(token!==serial||s!==current||!panel?.visible){s.writerMessage=previousMessage;return;}
      if(!fork){
        await s.reconnect();
        return;
      }
      const t=await client.fork(s.id,s.cwd,s.explicit?s.model:undefined);
      client.release(t.id);
      const child=make({...t,name:viText("Copy · ")+s.label});
      child.writerMessage=viText("History copied. Future messages go to the copy. Review the draft and permissions before sending.");
      if(s.explicit&&s.models){
        Object.assign(child,{models:s.models,model:s.model,effort:s.effort,explicit:true});
      }
      if(s.explicitTier){child.tier=s.tier;child.explicitTier=true}
      try{await child.load()}catch{child.writerMessage=viText("Copy created, but history could not load. Reopen it from recent chats.")}
      if(token!==serial||s!==current||!panel?.visible){
        s.writerMessage=viText("Open the new copy from recent chats. The original draft stayed in place.");
        return;
      }
      child.draft=s.draft;child.files=s.files;
      s.draft='';s.files=[];s.writerMessage='';
      await show(child);
    }catch(e){
      if(e.code==='WRITER_BUSY')s.writerBusy=true;
      s.writerMessage=e.code==='WRITER_BUSY'&&!s.deliveryUnknown?viText("The original chat is busy. Retry later or start a copy with history."):e.message;
    }finally{
      s.picking=false;s.recovering=false;draw(s,'input');
    }
  }
  async function reveal(){
    await v.commands.executeCommand('vichat.chat.focus');
    if(panel?.visible&&ready)post({type:'focusChat'});
  }
  async function show(s,edit=true){
    const prev=current;
    if(prev&&!prev.id&&(prev.draft||prev.files.length||prev.pending||prev.followups.items.length))remember(prev);
    picker=null;current=s;
    if(prev?.remote&&prev!==s&&!prev.pending&&!prev.picking)prev.close();
    if(s.remote)void s.connect();else composer.init(s);
    draw(s,'switch',edit);
    await reveal();
  }
  function visibility(){
    const visible=!!panel?.visible;
    v.commands.executeCommand('setContext','vichat.visible',visible);
    if(visible&&ready){if(current?.remote)quotas.refresh();else usage.read();draw(current,'visible')}
  }
  function resolveWebviewView(view){
    panel=view;ready=false;
    const media=v.Uri.joinPath(ctx.extensionUri,'media');
    const w=view.webview;
    w.options={enableScripts:true,localResourceRoots:[media]};
    const nonce=randomUUID();
    view.onDidChangeVisibility(visibility);
    view.onDidDispose(()=>{if(panel===view){ready=false;panel=undefined;visibility()}});
    w.onDidReceiveMessage(m=>{if(view===panel&&(view.visible||m.type==='ready'||m.type==='draft'))return receive(m).catch(error)});
    if(!current)initializeSession();
    visibility();
    w.html=viText.html(fs.readFileSync(path.join(ctx.extensionPath,'chat.html'),'utf8'))
      .replaceAll('%%SOURCE%%',w.cspSource).replaceAll('%%NONCE%%',nonce)
      .replaceAll('%%MEDIA%%',w.asWebviewUri(media).toString());
  }
  ctx.subscriptions.push(window.registerWebviewViewProvider('vichat.chat',{resolveWebviewView},
    {webviewOptions:{retainContextWhenHidden:true}}));
  function initializeSession(){
    const {startupSession,restoreCodex}=require('../sessions/startup');
    const last=settings().get('restoreLastChat',true)&&ctx.workspaceState.get('vichat.last');
    const remote=startupSession(last,workspace,remoteIndex);
    if(remote){
      current=make(remote);
      void current.connect();
      return;
    }
    const initial=current=newChat(),token=serial;
    composer.init(initial);
    if(typeof last!=='string'||!last)return;
    const unavailable=()=>window.showWarningMessage(viText("ViChat · Could not restore the last chat. Reopen it from Projects and chats."));
    if(last.startsWith('acp:')){unavailable();return}
    void restoreCodex(last,{
      client,make,unavailable,
      untouched:()=>!closed&&!picker&&serial===token&&current===initial&&!initial.draft&&!initial.pending&&!initial.picking&&
        !initial.files.length&&!initial.followups.items.length&&initial.access===defaultAccess()&&!initial.preferenceEdited,
      commit(s){sessions.delete(initial.key);current=s;composer.init(s);draw(s,'restored')},
      discard(s){if(current!==s&&!s.pending)sessions.delete(s.key)}
    });
  }
  function newChat(cwd=projectDir(),projectId,provider='codex'){
    // Discard only an untouched, disposable landing page. Keep drafts and running chats.
    if(current?.isNew&&!current.id&&!current.pending&&!current.picking&&!current.files.length&&!current.draft&&!current.followups.items.length){
      visits=visits.filter(id=>id!==current.key);
      sessions.delete(current.key);
    }
    if(provider!=='codex')return make({remote:true,provider,cwd,name:agents[provider].name+viText(" · New chat")});
    return make({name:viText("New chat · ")+(path.basename(cwd)||cwd),cwd,projectId});
  }
  function start(){
    ++serial;
    const cwd=projectDir();
    const p=directory.list(current,remoteIndex()).find(x=>x.root===cwd);
    const provider=current?.remote&&current.cwd===cwd?current.remote:'codex';
    return show(newChat(cwd,p?.nativeId,provider));
  }
  async function inProject(id){
    const p=project(id);if(!p)return;
    const token=++serial;
    const cwd=p.roots.length===1?p.root:await window.showQuickPick(p.roots,{title:viText("Choose a project folder")});
    if(!cwd||token!==serial)return;
    return startIn(cwd,p.nativeId,token);
  }
  async function startIn(cwd,nativeId,token,view){
    const s=current;
    if(!await fs.promises.stat(cwd).then(x=>x.isDirectory(),()=>false))throw Error(viText("Folder unavailable. Check ")+cwd);
    if(closed||token!==serial||current!==s||!panel?.visible||(view&&picker!==view))return;
    // Explicit project changes retain the selected agent, never its chat or grants.
    await show(newChat(cwd,s.remote?undefined:nativeId,s.remote||'codex'));
  }
  // Freeze visit order for a gesture. Only the chosen chat gets loaded.
  let cycle;
  function cycleList(m){
    const local=new Map(),known=new Map();
    for(const s of sessions.values()){
      local.set(s.key,s);
      if(s.id)local.set(s.id,s);
    }
    for(const {t} of [...recent.values(),...choices.values()])if(t.id)known.set(t.id,t);
    for(const t of remoteIndex())known.set(t.id,{...t,remote:true});
    const rows=[],targets=new Map(),limit=preferences().recentChatCount;
    const ids=[...visits];
    // The startup screen can already have an indexed list but no visits yet.
    if(!visits.some(id=>id!==current.id&&id!==current.key))for(const {t} of recent.values())if(t.id)ids.push(t.id);
    for(const id of ids){
      const s=local.get(id),t=known.get(id);
      if(s===current||id===current.id||targets.has(id))continue;
      if(s&&!s.id&&!s.pending&&!s.draft&&!s.files.length&&!s.followups.items.length)continue;
      if(!s&&!t&&id.startsWith('acp:'))continue;
      const provider=s?.remote||(t?.remote&&t.provider);
      const draft=!s?.id&&s?.draft?.trim().replace(/\s+/g,' ').slice(0,48);
      const name=draft?viText("Draft · ")+draft:s?.label||(t?title(t):viText("Chat · ")+id.slice(-8));
      rows.push({id,name,cwd:s?.cwd||t?.cwd||'',agent:agents[provider]?.name||'Codex',busy:!!s?.pending});
      targets.set(id,{s,t});
      if(rows.length>=limit)break;
    }
    cycle={request:m.request,source:current,targets,rows};
    post({type:'cycleRows',request:m.request,key:current.key,rows});
  }
  async function cycleNames(m){
    // After a restart we have only IDs. Resolve metadata for a held switcher,
    // never block a tap on the other threads or persist titles and drafts.
    const snapshot=cycle;
    if(snapshot?.source!==current||snapshot.request!==m.request||snapshot.resolving)return;
    snapshot.resolving=true;
    await Promise.all(snapshot.rows.map(async row=>{
      const target=snapshot.targets.get(row.id);
      if(target.s||target.t)return;
      const t=await client.read(row.id).catch(()=>null);
      if(cycle!==snapshot||current!==snapshot.source||!t||t.id!==row.id||t.archived)return;
      target.t=t;row.name=title(t);row.cwd=t.cwd||'';
      post({type:'cycleRows',request:m.request,key:current.key,rows:snapshot.rows});
    }));
  }
  async function cycleGo(m){
    if(cycle?.source!==current||cycle.request!==m.request)return;
    const target=cycle.targets.get(m.id);
    if(!target)return;
    cycle=null;
    const token=++serial,source=current;
    let {s,t}=target;
    if(!s){
      t=t||await client.read(m.id);
      if(token!==serial||source!==current||!panel?.visible)return;
      if(!t||t.id!==m.id||t.archived)throw Error(viText("This chat is no longer available. Choose another from history."));
      s=[...sessions.values()].find(x=>x.id===t.id)||make(t);
    }
    if(!s.pending&&!s.entries.length&&s.id)await s.load();
    if(token!==serial||source!==current||!panel?.visible)return;
    await show(s,m.edit!==false);
  }
  async function resume(m){
    const c=(m.recent?recent:choices).get(m.id);
    if(!c)return;
    const id=++serial;
    const s=c.s||[...sessions.values()].find(x=>x.id===c.t.id)||make(c.t);
    await s.load();
    if(id===serial)return show(s);
  }
  async function select(){
    openHistory=true;
    await reveal();
    if(ready&&openHistory){post({type:'openHistory'});openHistory=false}
  }
  async function add(){
    const editor=window.activeTextEditor;
    if(!editor||editor.document.uri.scheme!=='file')return window.showInformationMessage(viText("Open a file or select code first."));
    const target=current,doc=editor.document,sel=editor.selection;
    const name=path.basename(doc.fileName)+(sel.isEmpty?'':('#L'+(sel.start.line+1)+'-L'+(sel.end.line+1)));
    const files=require('../../attachments');
    const file=await files.pack(name,Buffer.from(doc.getText(sel.isEmpty?undefined:sel)));
    if(target!==current)throw Error(viText("The conversation changed. Attach the file again."));
    if(!current)await show(make({name:viText("New conversation"),cwd:workspace.getWorkspaceFolder(doc.uri)?.uri.fsPath||path.dirname(doc.fileName)}));
    if(current.pending||current.picking)throw Error(viText("Wait for the current turn to finish before adding files."));
    files.add(current.files,file);draw(current,'input');await reveal();
  }
  ctx.subscriptions.push(keymap.onKeys(()=>{
    if(ready)publishKeys();
    v.commands.executeCommand('vscode-neovim.lua','if _G.ViChatReloadKeys then vim.schedule(_G.ViChatReloadKeys) end').catch(()=>{});
  }));
  ctx.subscriptions.push(workspace.onDidChangeConfiguration(e=>{
    if(e.affectsConfiguration('vichat.defaultAccess'))modelMemory.resetAccess();
    if(changed(e)&&ready)publishKeys();
    if(e.affectsConfiguration('vichat.shortcuts')){
      v.commands.executeCommand('vscode-neovim.lua','if _G.ViChatReloadKeys then vim.schedule(_G.ViChatReloadKeys) end').catch(()=>{});
    }
    if(e.affectsConfiguration('vichat.composerEnterBehavior')||e.affectsConfiguration('vichat.followUpQueueMode')||e.affectsConfiguration('vichat.confirmFullAccess'))draw(current);
  }));
  const poll=setInterval(()=>{if(panel?.visible&&current?.id&&!current.remote&&!current.pending)current.load(false,false).catch(()=>{})},8000);
  const focus=reveal;
  for(const [name,fn] of Object.entries({focus,new:start,select,add,shortcutSettings})){
    ctx.subscriptions.push(v.commands.registerCommand('codexKeys.'+name,()=>fn().catch(error)));
  }
  if(settings().get('openOnStartup',true)){
    // Show the preferred view once. Never take it back after a manual switch.
    v.commands.executeCommand('vichat.chat.focus',{preserveFocus:true}).catch(error);
  }
  ctx.subscriptions.push({dispose(){closed=true;clearInterval(poll);for(const s of sessions.values())s.close?.();client.close();v.commands.executeCommand('setContext','vichat.visible',false)}});
  if(ctx.extensionMode===v.ExtensionMode.Test)return {client,context:ctx,get panel(){return panel},get current(){return current}};
}
module.exports={activateChat};
