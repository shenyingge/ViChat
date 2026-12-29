'use strict';
(()=>{
const host=acquireVsCodeApi(),$=s=>document.querySelector(s);
const main=$('main'),input=$('textarea'),rows=$('#rows'),tips=$('#tips'),hints=$('#hints');
// Defaults also cover the brief interval before the extension host is ready.
let prefs={keys:{recent:'  ',history:' h',projects:' p',agent:'a',input:'i',source:'gf',definition:'gd',
  down:'j',up:'k',pageDown:'d',pageUp:'u',bottom:'G',hints:'f'},recentChatCount:6,smoothScroll:true};
const label=id=>!prefs.keys[id]?viText("Unbound"):prefs.keys[id].replace(/^  $/,viText("Space Space")).replace(/^ /,viText("Space "));
let pendingKey='',pendingUntil=0;
function resetKeys(){pendingKey='';pendingUntil=0}
const directories=directoryView(send,node,()=>{if(!$('#threads').open)(editing?input:main).focus({preventScroll:true})});
const history=historyView(send,()=>{if(!$('#threads').open)(editing?input:main).focus({preventScroll:true})},()=>prefs.recentChatCount);
const rich=richView(send,node),compose=composeView(send),usage=usageView(send,node);
const renderAnswer=answerRenderer({node,send,rich,stopFollowing:()=>{follow=false}});
const anchorSelector='a[data-path],a[data-url]';
let key,hasImage=false,busy=false,follow=true,chosen,choices=[],prefix='',queued,editing=false;
let enter='enter',queueMode='queue',turn;
const positions=chatPositions(128);
function send(type,data={}){host.postMessage({type,key,...data})}
function node(tag,cls,text){const e=document.createElement(tag);e.className=cls;e.textContent=text;return e}
function help(note){
  $('.keys').hidden=editing&&!note;
  $('#mode').textContent=editing?viText("Insert"):choices.length?viText("Jump"):viText("Read");
  tips.textContent=note||(editing?viText("Enter Send · Shift+Enter New line · Esc Read"):(prefs.keys.recent==='  '?viText("Space ×2"):label('recent'))+viText(" Chats · ")+label('agent')+viText(" Tools · ")+label('hints')+viText(" Jump · ")+label('input')+viText(" Insert"));
}
function clearHints(){
  choices=[];prefix='';hints.replaceChildren();help();
  if(queued){const msg=queued;queued=null;paint(msg)}
}
function mark(a){
  chosen?.classList.remove('picked');chosen=a;chosen?.classList.add('picked');
}
function mode(edit){
  clearHints();resetKeys();editing=edit;
  if(edit)input.focus({preventScroll:true});else{follow=false;main.focus({preventScroll:true})}
  help();
}
function open(a,source=false){
  if(!a)return;
  mark(a);follow=false;
  if(a.dataset.url)send('external',{url:a.dataset.url});
  else if(a.dataset.browser==='snippet')a.click();
  else send('jump',{target:a.dataset.path,label:a.textContent,browser:!source});
  clearHints();
}
function relativeTime(value){
  if(!value)return viText("Draft");
  const minutes=Math.floor((Date.now()/1000-value)/60);
  if(minutes<1)return viText("Just now");
  if(minutes<60)return minutes+viText(" min ago");
  if(minutes<1440)return Math.floor(minutes/60)+viText(" hr ago");
  if(minutes<10080)return Math.floor(minutes/1440)+viText(" d ago");
  return new Date(value*1000).toLocaleDateString(viText.locale);
}
function loadRecent(clear=false){
  if(clear){
    $('#recent').replaceChildren();
    for(const id of ['welcome','homeActions','recentCaption','pickHistory'])$('#'+id).hidden=true;
  }
  const status=$('#recentStatus');
  status.hidden=false;
  status.querySelector('i').hidden=false;
  status.querySelector('span').textContent=viText('Loading recent chats…');
  $('#retryRecent').hidden=true;
  send('history',{recent:true});
}
function recent(m){
  if(m.key!==key||$('#home').hidden)return;
  const list=$('#recent'),all=$('#pickHistory');
  const empty=!m.rows?.length,issue=m.warning||m.error;
  const status=$('#recentStatus');
  status.hidden=!issue;
  status.querySelector('i').hidden=true;
  status.querySelector('span').textContent=m.warning||viText('Could not load recent chats.');
  $('#recentCaption').hidden=empty;
  $('#welcome').hidden=!empty||!!issue;
  $('#homeActions').hidden=!empty&&!issue;
  $('#retryRecent').hidden=!issue;
  list.replaceChildren();
  for(const t of m.rows||[]){
    const row=node('button','recent','');
    row.title=t.name+'\n'+t.cwd;
    const dir=t.cwd?t.cwd.split('/').filter(Boolean).pop()||'':'';
    const meta=node('small','recentMeta','');
    if(dir)meta.append(node('span','recentDir',dir));
    meta.append(node('span','recentTime',relativeTime(t.updated)));
    trackRow(row,t);row.append(node('span','recentTitle',t.name),meta);
    row.onclick=()=>send('resume',{id:t.id,recent:true});
    list.append(row);
  }
  all.hidden=empty||(!m.count&&!m.cursor);
  all.textContent=m.error?viText("Open recent chat"):m.cursor?viText("View all"):viText("View all (")+m.count+viText(")");
}
function actionIcon(type,name,label,title=label){
  const button=node('button','icon '+type,'');
  button.title=title;button.setAttribute('aria-label',label);button.append(icon(name));
  return button;
}
function updateRow(item,r,latest=false,remote=false){
  const live=r.id==='pending';
  const heading=JSON.stringify([r.question,r.files,r.modelName,latest,r.id,latest&&remote]);
  if(!item.answer||item.heading!==heading){
    item.heading=heading;item.replaceChildren();
    if(r.question)item.append(node('div','question',r.question));
    if(r.files?.length)item.append(node('div','sentFiles',viText("Attachments · ")+r.files.map(f=>f.name).join(viText.locale==='en'?', ':'、')));
    if(latest&&r.question){
      const tools=node('div','questionTools','');
      const edit=actionIcon('editQuestion','edit',viText("Edit again"),viText("Edit again · Keep the original answer"));
      edit.onclick=()=>send('editQuestion',{id:r.id,turn});tools.append(edit);
      if(!remote){
        const undo=actionIcon('revertQuestion','undo',viText("Undo turn"),viText("Undo turn · Confirm removal of the last exchange and keep file changes"));
        undo.onclick=()=>send('revertQuestion',{id:r.id,turn});tools.append(undo);
      }
      item.append(tools);
    }
    if(r.modelName)item.append(node('div','turnModel',r.modelName));
    item.progress=node('div','progress-area','');
    item.answer=node('div','answer','');
    item.tail=node('div','answer-tail','');
    item.prompts=node('div','promptHistory','');
    item.append(item.progress,item.prompts,item.answer,item.tail);
  }
  item.dataset.id=r.id;
  if(live)rich.promptRows($('#requests'),r.prompts?.filter(q=>!q.values),key,turn,r.id,true);
  rich.promptRows(item.prompts,live?r.prompts?.filter(q=>q.values):r.prompts,key,turn,r.id,!live&&latest&&!r.notice);
  const progress=item.progress,signature=JSON.stringify([live,r.progress,r.durationMs,r.activity,!!r.text,!!r.questions?.length]);
  if(progress.signature!==signature){
    const expanded=new Set([...progress.querySelectorAll('details[open]')].filter(el=>!el.closest('details:not([open])')).map(el=>el.dataset.part));
    rich.activity(progress,r,expanded,(el,text)=>renderAnswer(el,text,live));
    progress.signature=signature;
  }
  renderAnswer(item.answer,r.text||'',live);
  const plainText=String(r.text||'').replace(/\s+/g,' ').trim();
  const tail=item.tail,extra=JSON.stringify([plainText,r.questions,r.notice,latest,live]);
  if(tail.signature!==extra){
    tail.replaceChildren();tail.signature=extra;
    for(const q of (live||latest&&!r.notice)?r.questions||[]:[]){
      const title=String(q.title||'').replace(/\s+/g,' ').trim();
      if(title&&!plainText.includes(title))tail.append(node('div','questionTitle',q.title));
      const opts=(q.options||[]).map(opt=>typeof opt==='string'?opt:opt.label).filter(Boolean);
      if(opts.length){
        const group=node('div','suggestions','');
        for(const label of opts){
          const option=node('button','suggestion',label);
          option.onclick=e=>{e.stopPropagation();input.value=label;send('draft',{value:label});updateInput();mode(true)};
          group.append(option);
        }
        tail.append(group);
      }
    }
    if(r.notice)tail.append(node('div','meta',r.notice));
  }
}
const stream=streamFrames(flushStream);
function flushStream(m){
  if(!m||m.key!==key||m.turn!==turn||!busy)return;
  if(choices.length){if(!queued||queued.type!=='state')queued=m;return}
  const item=rows.lastElementChild;
  if(item?.dataset.id!=='pending')return;
  const oldIndex=chosen?links().indexOf(chosen):-1;
  updateRow(item,m.row);
  if(chosen&&!chosen.isConnected)mark(links()[oldIndex]);
  pinBottom();
}

function paint(m){
  if(m.type==='cycleRows'){
    if(cycle&&m.key===key&&m.request===cycle.request){cycle.rows=m.rows;updateCycle()}
    return;
  }
  if(m.type==='keymap'){
    prefs=m.prefs;
    resetKeys();cancelScroll();
    if(shortcuts.open)filterShortcuts();
    if(!choices.length&&!windowKeys)help();
    return;
  }
  if(m.type==='stream'){
    if(m.key!==key||m.turn!==turn||!busy)return;
    stream.push(m);
    return;
  }
  if(m.type==='asyncResult'){rich.answerResult(m.key,m.id,m.accepted);return}
  if(m.type==='running')return history.running(m);
  if(m.type==='usage')return usage(m);
  if(['directories','directorySelected','directoryError'].includes(m.type)){if(m.key===key)directories.draw(m);return}
  if(m.type==='projectRows')return history.projectRows(m);
  if(m.type==='recent')return recent(m);
  if(m.type==='openHistory'){if(directories.visible)directories.close();if(shortcuts.open)shortcuts.close();return history.open()}
  if(m.type==='history')return history.draw(m);
  if(m.type==='focusChat'&&(directories.visible||shortcuts.open||$('#threads').open||$('#usagePanel').open||$('#preferences').open))return;
  if(m.type==='focusChat'){
    if(!key){main.focus({preventScroll:true});return}
    if(!$('#preview').open&&!document.activeElement?.closest?.('form'))(editing?input:main).focus({preventScroll:true});
    return;
  }
  if(m.type==='draftImage'&&m.key===key){
    const active=[...document.querySelectorAll('#files .chip:enabled')].some(b=>b.dataset.imageId===m.id);
    if(active&&!busy&&!document.querySelector('dialog[open]'))rich.draftImage(m);
    return;
  }
  if(m.type==='preview'&&m.key===key)return rich.preview(m);
  if(m.type!=='state')return;
  stream.clear();
  $('footer').hidden=false;compose.draw(m);usage.select(m.composer?.agent||'codex',m.composer?.model);
  const previewId=$('#display .draftPreview')?.dataset.imageId;
  if(previewId&&(m.busy||!m.composer?.files?.some(f=>f.id===previewId)))$('#preview').close();
  rich.forms(m.busy?m.requests||[]:[],m.key);
  const change=m.key!==key;
  if(change)cancelCycle();
  if(choices.length&&!change&&!m.reason){queued=m;return}
  if(choices.length){queued=null;clearHints()}
  if(change){
    cancelScroll();
    if(directories.visible)directories.close();
    if(shortcuts.open)shortcuts.close();
    if($('#preview').open)$('#preview').close();
    if(key)positions.set(key,{scroll:main.scrollTop,follow,index:links().indexOf(chosen)});
    queued=null;clearHints();mark(null);key=m.key;follow=positions.get(key)?.follow??true;
  }
  const oldIndex=links().indexOf(chosen),oldTop=main.scrollTop,oldHeight=main.scrollHeight;
  const wasFirst=rows.firstElementChild?.dataset.id;
  busy=m.busy;hasImage=!!m.composer?.hasImage;turn=m.turn;enter=m.enter||'enter';queueMode=m.queueMode||'queue';
  $('#running').hidden=!busy&&!m.externalBusy;
  $('#stop').hidden=!busy;
  $('#recall').hidden=!busy;
  $('#recall').disabled=!!m.recalling;
  $('#recall').setAttribute('aria-label',m.recalling?viText("Undoing…"):$('#recall').title);
  const queue=$('#queue');
  if(queue.signature!==JSON.stringify([busy,!!m.writerBusy,!!m.deliveryUnknown,m.queue])){
    queue.signature=JSON.stringify([busy,!!m.writerBusy,!!m.deliveryUnknown,m.queue]);queue.replaceChildren();
    for(const item of m.queue||[]){
      const row=node('div','queued',''),label=node('span','queuedText',item.text);
      label.title=item.text;
      row.append(node('small',item.paused?'pausedTag':'queueTag',item.paused?viText("Paused"):viText("Queued")),label);
      for(const [type,glyph,label,title] of [
        ['sendQueued',busy?'steer':'up',busy?viText("Steer now"):viText("Send")],
        ['takeQueued','edit',viText("Withdraw queued message"),viText("Return to input")],
        ['removeQueued','close',viText("Remove"),viText("Remove from queue")]
      ]){
        const b=actionIcon(type,glyph,label,title);
        b.disabled=!!item.sending||(type==='sendQueued'&&(!!m.writerBusy||!!m.deliveryUnknown));
        if(type==='sendQueued'&&busy&&m.composer?.agentName)b.hidden=true;
        if(type==='sendQueued'&&m.deliveryUnknown)b.title=viText('Reconnect to check history before sending.');
        else if(type==='sendQueued'&&m.writerBusy)b.title=viText("The original chat is busy. Reconnect or start a new chat with history.");
        b.onclick=()=>send(type,{id:item.id,turn});row.append(b);
      }
      queue.append(row);
    }
  }
  if(!busy||m.rows.at(-1)?.id!=='pending')rich.promptRows($('#requests'),[],key,turn);
  const home=!m.rows.length;
  $('#home').hidden=!home;
  $('#title').textContent=home?(m.composer?.agentName||viText("New chat")):m.title;
  $('#title').title=m.cwd;
  $('#folder').textContent=m.cwd.split('/').pop()||m.cwd;
  $('#projectMenu').title=m.cwd+viText(" · Switch project (Space p)");$('#folder').title=m.cwd;$('#older').hidden=!m.older;
  if(change||m.reason==='recalled'||m.reason==='failed'||m.reason==='disconnected')input.value=m.draft||'';
  input.placeholder=m.rows.length?viText("Ask a follow-up"):viText("Type a message");
  updateInput();
  if(m.reason==='recalled'||m.reason==='input'||m.reason==='switch'){if($('#threads').open)$('#threads').close();mode(m.edit!==false)}
  if(m.reason==='start'&&editing){follow=true;mark(null)}
  if(!m.rows.length){
    rows.replaceChildren();
    if(change||wasFirst||m.reason==='visible'||m.reason==='switch')loadRecent(change||!!wasFirst);
  }else{
    const cache=new Map(change?[]:[...rows.children].map(el=>[el.dataset.id,el]));
    const parts=m.rows.map(r=>{
      const item=cache.get(r.id)||(m.reason==='done'&&r===m.rows.at(-1)?cache.get('pending'):null)||node('article','','');
      updateRow(item,r,r===m.rows.at(-1)&&!m.externalBusy&&!m.busy&&!m.writerBusy&&!m.deliveryUnknown,!!m.composer?.agentName);
      return item;
    });
    if(parts.length!==rows.children.length||parts.some((el,i)=>el!==rows.children[i]))rows.replaceChildren(...parts);
  }
  if(change){
    const pos=positions.get(key);
    mode(m.edit!==false);
    follow=pos?.follow??true;
    main.scrollTop=pos?.scroll??main.scrollHeight;lastScrollTop=main.scrollTop;mark(links()[pos?.index]);
  }else{
    if(chosen&&!chosen.isConnected)mark(links()[oldIndex]);
    const prepend=wasFirst&&m.rows[0]?.id!==wasFirst&&m.rows.some(r=>r.id===wasFirst);
    if(prepend)main.scrollTop=oldTop+main.scrollHeight-oldHeight;
    else if(follow&&Date.now()>scrollingUntil)main.scrollTop=main.scrollHeight;
    lastScrollTop=main.scrollTop;
  }
}
function links(){return [...rows.querySelectorAll('a[data-path],[data-browser]')].filter(a=>!a.closest('details:not([open])'))}
function rect(a){
  const b=main.getBoundingClientRect();
  const t=a.closest('table')?.getBoundingClientRect()||b;
  const left=Math.max(b.left,t.left),right=Math.min(b.right,t.right);
  const top=Math.max(b.top,t.top),bottom=Math.min(b.bottom,t.bottom);
  for(const r of a.getClientRects()){
    if(r.bottom>top&&r.top<bottom&&r.right>left&&r.left<right)
      return {left:Math.max(left,r.left),top:Math.max(top,r.top)};
  }
}
function hint(source=false){
  follow=false;
  const shown=links().filter(rect),abc='asdfghjklqwertyuiopzxcvbnm';
  if(!shown.length){help(viText("No links to open on this screen"));return}
  const width=shown.length<=abc.length?1:Math.ceil(Math.log(shown.length)/Math.log(abc.length));
  choices=shown.map((a,i)=>{
    let label='';for(let j=0;j<width;j++){label=abc[i%abc.length]+label;i=Math.floor(i/abc.length)}
    const r=rect(a),badge=node('kbd','',label);
    hints.append(badge);
    badge.style.top=Math.max(main.getBoundingClientRect().top,r.top+1)+'px';
    badge.style.left=Math.min(innerWidth-badge.offsetWidth-4,Math.max(2,r.left-badge.offsetWidth-4))+'px';
    return {a,label,badge,source};
  });
  help(viText("Press a yellow letter to open · Esc Cancel"));
}
const {updateInput,submit}=messageInput({
  $,input,send,state:()=>({busy,queueMode,turn,hasImage}),afterSubmit:()=>{mode(true);follow=true}
});
input.addEventListener('focus',()=>{editing=true;clearHints();help()});
main.addEventListener('click',e=>{
  if(e.target.closest('summary,button,input,select,textarea')||e.defaultPrevented)return;
  const link=e.target.closest(anchorSelector)||e.target.closest('.linkCell')?.querySelector(anchorSelector);
  if(!link){if(!e.target.closest('a,img'))mode(false);return}
  if(e.detail&&window.getSelection()?.type==='Range')return;
  e.preventDefault();e.stopPropagation();
  mode(false);open(link);
},true);
main.addEventListener('scroll',e=>{if(choices.length&&e.target.matches?.('table'))clearHints()},true);
const reducedMotion=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
let scrollRaf=0,scrollingUntil=0,lastScrollTop=0,scrollAnim=0,scrollTarget=0,scrollLastFrame=0;
function cancelScroll(){if(scrollAnim){cancelAnimationFrame(scrollAnim);scrollAnim=0}}
function clampScroll(y){return Math.max(0,Math.min(Math.max(0,main.scrollHeight-main.clientHeight),y))}
function glideStep(now){
  const dt=Math.min(0.05,Math.max(0.001,(now-scrollLastFrame)/1000));
  scrollLastFrame=now;
  const cur=main.scrollTop,diff=scrollTarget-cur;
  if(Math.abs(diff)<1.2){
    main.scrollTop=scrollTarget;lastScrollTop=main.scrollTop;scrollAnim=0;return;
  }
  main.scrollTop=cur+diff*(1-Math.exp(-22*dt));
  lastScrollTop=main.scrollTop;
  scrollAnim=requestAnimationFrame(glideStep);
}
function glideTo(target){
  scrollTarget=clampScroll(target);
  if(!prefs.smoothScroll||reducedMotion()){
    cancelScroll();main.scrollTop=scrollTarget;lastScrollTop=main.scrollTop;return;
  }
  if(!scrollAnim){scrollLastFrame=performance.now();scrollAnim=requestAnimationFrame(glideStep)}
}
function glideBy(delta){glideTo((scrollAnim?scrollTarget:main.scrollTop)+delta)}
function atBottom(){return main.scrollHeight-main.clientHeight-main.scrollTop<=4}
function pinBottom(){
  if(follow&&!choices.length&&!scrollAnim&&Date.now()>scrollingUntil){
    main.scrollTop=main.scrollHeight;
    lastScrollTop=main.scrollTop;
  }
}
main.addEventListener('scroll',()=>{
  const top=main.scrollTop;
  if(!scrollAnim&&top<lastScrollTop-2&&!choices.length)follow=false;
  lastScrollTop=top;
  if(!scrollRaf)scrollRaf=requestAnimationFrame(()=>{
    scrollRaf=0;
    if(!choices.length&&atBottom())follow=true;
  });
},{passive:true});
main.addEventListener('wheel',e=>{
  cancelScroll();
  if(choices.length)clearHints();
  const inner=e.target.closest?.('pre,table,.katex-display');
  const innerCanScroll=inner&&inner.scrollHeight>inner.clientHeight+1&&
    ((e.deltaY<0&&inner.scrollTop>0)||(e.deltaY>0&&inner.scrollTop+inner.clientHeight<inner.scrollHeight-1));
  if(e.deltaY<0){
    follow=false;
    scrollingUntil=Date.now()+90;
    return;
  }
  if(innerCanScroll){scrollingUntil=Date.now()+90;return}
  scrollingUntil=Date.now()+90;
  if(e.deltaY>0&&atBottom())follow=true;
},{passive:true});
window.addEventListener('resize',()=>{clearHints();updateInput()});
const settingsDialog=$('#preferences');
$('#settings').onclick=()=>settingsDialog.showModal();
$('#closeSettings').onclick=()=>settingsDialog.close();
settingsDialog.onclose=()=>{if($('#threads').open)$('#settings').focus({preventScroll:true});else (editing?input:main).focus({preventScroll:true})};
$('#vichatSettings').onclick=()=>{settingsDialog.close();send('vichatSettings')};
for(const d of [settingsDialog,$('#usagePanel')])d.addEventListener('click',e=>{if(e.target===d)d.close()});

function suggest(question){
  if(input.value||input.readOnly)return;
  input.value=question;
  send('draft',{value:question});
  updateInput();mode(true);
}
$('#traceProject').onclick=()=>suggest(viText('Where does this project start? Trace the main execution path with file and line references. Do not change files.'));
$('#reviewDiff').onclick=()=>suggest(viText('Review my local Git changes for bugs and missing tests. Cite the relevant lines. Do not change files.'));
$('#checkTools').onclick=()=>send('checkTools');
$('#retryRecent').onclick=()=>loadRecent();
$('#create').onclick=()=>send('new');
$('#recall').onclick=()=>send('recall',{turn});
$('#older').onclick=()=>{follow=false;send('older')};$('#go').onclick=()=>submit();$('#stop').onclick=()=>{send('stop');input.focus()};
window.addEventListener('message',e=>paint(e.data));
let windowKeys=0;
// The cheat sheet is local to reading mode. Its search field never edits the draft.
const shortcuts=$('#shortcuts'),filterKeys=$('#shortcutSearch'),shortcutList=$('#shortcutList');
function editorGroups(){
  const {editor}=prefs;
  const labels=keys=>Object.fromEntries(Object.entries(keys).map(([k,v])=>[k,v||viText("Unbound")]));
  const file=labels(prefs.file||{}),inline=labels(prefs.inline||{});
  if(!editor)return [];
  const keys=id=>!editor[id]?viText("Unbound"):viText("Space ")+editor[id].trim().split('').join(' ');
  return [
    [viText("Code editor · Neovim"),[
      [viText("Ask about selection or current line"),keys('ask'),viText("code understand explain inline")],
      [viText("Answer history for current file"),keys('fileHistory'),viText("code review")],
      [viText("Ask (VS Code default)"),'Ctrl+Shift+A'],[viText("Focus chat on the right"),keys('focus')+' / '+keys('chat')],[viText("Switch conversations"),keys('select')]
    ]],
    [viText("Inline question"),[
      [viText("Agent, model and reasoning settings"),inline.menu,viText("option agent permissions speed depth")],
      [viText("Send question / New line"),inline.send+' / Shift+Enter'],[viText("Scroll answer"),file.next+' / '+file.previous],[viText("Follow up / Back to file history"),file.follow+' / '+file.back],[viText("Select / Confirm in menu"),'j k / Enter'],[viText("Close input or answer"),'Esc']
    ]],
    [viText("Answer history"),[
      [viText("Next / Previous · Select code automatically"),file.next+' / '+file.previous,viText("preview selection")],
      [viText("Search this file’s answers"),file.find],[viText("Expand answer"),file.open],[viText("Start / End of answer"),file.first+' / '+file.last],
      [viText("Follow up / Back to list"),file.follow+' / '+file.back],[viText("Close history"),'Esc']
    ]]
  ];
}
const groups=()=>[
  ...editorGroups(),
  [viText("Chats and tools"),[
    [viText("Previous chat · Hold Ctrl and press Tab to cycle"),'Ctrl+Tab',viText("Ctrl+Shift+Tab reverse recent chats")],
    [viText("Recent chats and search"),label('recent'),viText("recent chat switch")],
    [viText("Search all chats"),label('history'),viText("History")],
    [viText("Switch project and keep tool"),label('projects'),viText("directory workspace")],[viText("Toggle favorite in project list"),'p',viText("pin favorite")],
    [viText("Start a chat"),'⌘ N',viText("cmd+n new chat")],
    [viText("Switch agent"),label('agent'),viText("tool switch model")],
    ...Array.from($('#agent').options).slice(0,9).map((tool,index)=>[tool.text,label('agent')+(index+1),viText("Switch tool")])
  ]],
  [viText("Reading and typing"),[
    [viText("Enter read mode"),'Esc',viText("Leave insert mode")],[viText("Resume typing"),label('input')],[viText("Scroll down / up"),label('down')+' / '+label('up')],
    [viText("Page down / up"),label('pageDown')+' / '+label('pageUp'),viText("ctrl+d ctrl+u page")],[viText("Top / Bottom of page"),'gg / '+label('bottom'),viText("top bottom")],
    [viText("Send message"),'⌘ Enter','cmd+enter ctrl+enter'],[viText("New line in input"),'Shift Enter','shift+enter']
  ]],
  [viText("Links and windows"),[
    [viText("Open link by letter"),label('hints')+viText(" + letter"),viText("jump web file HTML")],[viText("Go to source"),label('source')+' / '+label('definition'),viText("code file")],
    [viText("Next / Previous link"),'Tab / ⇧ Tab','shift+tab'],[viText("Open selected link"),'Enter'],
    [viText("Return to code editor"),'Ctrl W  h',viText("ctrl+w h ctrl+w p window")],
    [viText("Return to chat on the right"),'Ctrl W  l',viText("ctrl+w l window Neovim")]
  ]],
  [viText("Document reader"),[
    [viText("Read current file / clipboard"),viText("Panel ···"),viText("More ViChat actions")],
    [viText("Toggle Markdown preview"),'⌘ ⇧ V','space m'],[viText("Markdown preview to the side"),'⌘ K  V','cmd+k v'],
    [viText("Preview static HTML"),'⌘ ⇧ V','cmd+shift+v'],[viText("Select link in preview"),label('hints')+viText(" + letter"),viText("Press Enter again for web links")],
    [viText("Switch windows in preview"),'Ctrl W  h/j/k/l',viText("ctrl+w w split")],
    [viText("Browse commit changes"),'Esc → j/k',viText("GitHub Changes in Commit Enter back to code")]
  ]],
  [viText("Cheat sheet"),[
    [viText("Toggle cheat sheet"),'?',viText("? shortcuts")],[viText("Search shortcuts"),'/'],[viText("Close cheat sheet"),'Esc']
  ]]
];
function normalizeKey(text){return text.toLowerCase().replace(/\u7a7a\u683c/g,'space').replace(/⌘/g,'cmd').replace(/⇧/g,'shift').replace(/[\s+]/g,'')}
function updateShortcutFade(){
  const more=shortcutList.scrollHeight-shortcutList.clientHeight-shortcutList.scrollTop>1;
  shortcutList.classList.toggle('more',more);
}
shortcutList.addEventListener('scroll',updateShortcutFade);
new ResizeObserver(updateShortcutFade).observe(shortcutList);
function filterShortcuts(){
  const query=normalizeKey(filterKeys.value);
  $('#shortcutProblem').hidden=!prefs.problem;
  $('#shortcutProblem').textContent=prefs.problem?prefs.problem+viText(" Using default shortcuts for this group."):'';
  shortcutList.replaceChildren();
  for(const [heading,items] of groups()){
    const section=node('section','','');
    section.append(node('h3','',heading));
    for(const [action,keys,terms=''] of items){
      if(query&&!normalizeKey([heading,action,keys,terms].join(' ')).includes(query))continue;
      const line=node('div','shortcutRow','');
      line.append(node('span','',action),node('kbd','',keys));
      section.append(line);
    }
    if(section.childElementCount>1)shortcutList.append(section);
  }
  $('#shortcutEmpty').hidden=!!shortcutList.childElementCount;
  shortcutList.scrollTop=0;
  updateShortcutFade();
}
function showShortcuts(){
  if(shortcuts.open||editing||choices.length)return;
  cancelScroll();resetKeys();windowKeys=0;
  filterKeys.value='';filterShortcuts();
  shortcuts.showModal();shortcutList.focus({preventScroll:true});
}
function closeShortcuts(){
  shortcuts.close();
  main.focus({preventScroll:true});
}
$('#shortcutSettings').onclick=()=>{closeShortcuts();send('shortcutSettings')};
$('#showShortcuts').onclick=showShortcuts;
$('#closeShortcuts').onclick=closeShortcuts;
filterKeys.oninput=filterShortcuts;
shortcuts.onclick=e=>{
  if(e.target!==shortcuts)return;
  const r=shortcuts.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeShortcuts();
};
function isShortcutKey(e){
  return e.key==='?'||e.key==='？'||(e.key==='/'&&e.shiftKey&&e.code==='Slash');
}
function sheetKey(e){
  if(e.key==='Escape'){e.preventDefault();closeShortcuts();return}
  if(e.target===filterKeys||e.ctrlKey||e.metaKey)return;
  if(isShortcutKey(e)){e.preventDefault();if(!e.repeat)closeShortcuts();return}
  if(e.key==='/'){e.preventDefault();filterKeys.focus();filterKeys.select();return}
  const step={j:76,k:-76,d:shortcutList.clientHeight/2,u:-shortcutList.clientHeight/2}[e.key];
  if(step){e.preventDefault();shortcutList.scrollTop+=step}
}

// Ctrl+Tab belongs to the chat frame only. The editor keeps its native MRU.
let cycle=null,cycleRequest=0;
const tray=node('div','cycleChats','');
tray.id='cycleChats';tray.hidden=true;tray.setAttribute('role','listbox');
tray.setAttribute('aria-label',viText("Recently used chats"));document.body.append(tray);
function cancelCycle(){
  if(!cycle)return;
  clearTimeout(cycle.timer);cycle=null;tray.hidden=true;tray.replaceChildren();
}
function updateCycle(){
  const c=cycle;
  if(!c?.rows)return;
  if(!c.rows.length){
    cancelCycle();help(viText("No other recent chats"));setTimeout(()=>{if(!cycle&&!windowKeys)help()},1500);return;
  }
  const index=((c.step%c.rows.length)+c.rows.length)%c.rows.length;
  if(c.released){
    cancelCycle();
    send('cycleGo',{id:c.rows[index].id,request:c.request,edit:editing});return;
  }
  if(!c.show)return;
  tray.replaceChildren(node('div','cycleHeading',viText("Recent · Release Ctrl to switch · Esc Cancel")));
  c.rows.forEach((r,i)=>{
    const row=node('div','cycleRow'+(i===index?' selected':''),'');
    row.setAttribute('role','option');row.setAttribute('aria-selected',String(i===index));
    const project=r.cwd.split(/[\\/]/).pop();
    row.append(node('div','cycleName',(r.busy?'● ':'')+r.name),node('small','',[project,r.agent].filter(Boolean).join(' · ')));
    tray.append(row);
  });
  tray.hidden=false;tray.querySelector('.selected').scrollIntoView({block:'nearest'});
}
function cycleTab(e){
  e.preventDefault();e.stopImmediatePropagation();
  if(e.repeat)return;
  if(!cycle){
    resetKeys();clearHints();windowKeys=0;
    const c=cycle={step:e.shiftKey?-1:0,request:++cycleRequest};
    c.timer=setTimeout(()=>{
      if(c!==cycle||c.released)return;
      c.show=true;updateCycle();
      if(c===cycle)send('cycleNames',{request:c.request});
    },120);
    send('cycleList',{request:c.request});
  }else{
    cycle.step+=e.shiftKey?-1:1;cycle.show=true;updateCycle();
  }
}
window.addEventListener('keydown',e=>{
  if(cycle&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancelCycle();return}
  if(e.key==='Tab'&&e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.isComposing&&e.keyCode!==229&&key&&!document.querySelector('dialog[open]')&&!directories.visible){
    cycleTab(e);return;
  }
  if(cycle&&!['Control','Shift'].includes(e.key))cancelCycle();
},true);
window.addEventListener('keyup',e=>{
  if(cycle&&e.key==='Control'){cycle.released=true;updateCycle()}
},true);
window.addEventListener('blur',cancelCycle);
window.addEventListener('blur',()=>{resetKeys();windowKeys=0});
window.addEventListener('focusin',resetKeys);
window.addEventListener('keydown',e=>{
  if(e.isComposing||e.keyCode===229||e.altKey||directories.visible||$('#threads').open||settingsDialog.open||$('#usagePanel').open||$('#picker').open)return;
  if(shortcuts.open)return sheetKey(e);
  if(e.target===input&&e.key==='Enter'&&(e.metaKey||e.ctrlKey)){
    e.preventDefault();submit(e.shiftKey);return;
  }
  if(e.metaKey)return;
  const k=e.key;
  if($('#preview').open&&k==='Escape')return;
  if(windowKeys>Date.now()){
    windowKeys=0;e.preventDefault();help();
    if(['h','p','w'].includes(k)){clearHints();send('left')}
    return;
  }
  if(e.ctrlKey&&k==='w'){
    resetKeys();
    e.preventDefault();e.stopPropagation();windowKeys=Date.now()+1500;
    help(viText("Ctrl+w  ·  h Editor on the left  ·  p Previous window"));
    setTimeout(()=>{if(windowKeys<Date.now())help()},1520);return;
  }
  if($('#preview').open)return;
  if(k==='Escape'){resetKeys();e.preventDefault();mode(false);return}
  if(e.target.closest?.('form,select,button')||e.target.matches?.('summary')&&['Enter',' ','Tab'].includes(k))return;
  if(k==='Enter'&&e.target.matches?.(anchorSelector)){
    e.preventDefault();mode(false);open(e.target);return;
  }
  if(e.target===input){
    if(k==='Enter'&&!e.shiftKey&&(enter==='enter'||(enter==='cmdIfMultiline'&&!input.value.includes('\n')))){
      e.preventDefault();submit();
    }
    return;
  }
  if(editing||e.target.closest?.('input,textarea,[contenteditable=true],[role=textbox]'))return;
  if(!choices.length&&!e.ctrlKey&&isShortcutKey(e)){
    e.preventDefault();if(!e.repeat)showShortcuts();return;
  }
  if(e.ctrlKey&&(choices.length||!['u','d'].includes(k)))return;
  if(choices.length){
    e.preventDefault();
    prefix+=k.toLowerCase();
    const eligible=choices.filter(c=>c.label.startsWith(prefix));
    for(const c of choices)c.badge.hidden=!eligible.includes(c);
    if(!eligible.length)clearHints();else if(eligible[0].label===prefix)open(eligible[0].a,eligible[0].source);
    return;
  }
  if(['Shift','Control','Alt','Meta'].includes(k))return;
  let action;
  if(e.ctrlKey)action=k==='u'?'pageUp':'pageDown';
  else if(k==='Enter'||k==='Tab')action=k;
  else{
    const now=Date.now(),entries=Object.entries({...prefs.keys,top:'gg'});
    if(e.repeat&&pendingKey){e.preventDefault();return}
    const seq=(now<pendingUntil?pendingKey:'')+k;
    resetKeys();
    // A mistyped second key can begin another binding.
    for(const inputKey of new Set([seq,k])){
      action=entries.find(([,value])=>value===inputKey)?.[0];
      if(action)break;
      if(entries.some(([,value])=>value.startsWith(inputKey))){
        e.preventDefault();
        if(!e.repeat){
          pendingKey=inputKey;
          pendingUntil=now+(prefs.sequenceTimeout||(k===' '?1100:900));
        }
        return;
      }
    }
    if(!action)return;
  }
  e.preventDefault();resetKeys();
  if(e.repeat&&!['up','down','pageDown','pageUp','Tab'].includes(action))return;
  if(action==='recent')return history.open('quick');
  if(action==='history')return history.open('search');
  if(action==='projects')return directories.open();
  if(action==='agent')return key&&compose.showAgents();
  if(action==='input')return key?mode(true):send('new');
  if(action==='source'||action==='definition')return chosen&&rect(chosen)?open(chosen,true):hint(true);
  if(action==='Enter')return chosen&&rect(chosen)?open(chosen):hint();
  if(action==='hints')return hint();
  if(action==='Tab'){
    const all=links();if(!all.length)return;
    let i=all.indexOf(chosen);
    if(i===-1)i=e.shiftKey?all.findLastIndex(rect):all.findIndex(rect);
    else i=(i+(e.shiftKey?-1:1)+all.length)%all.length;
    follow=false;mark(all[i]||all[0]);chosen.scrollIntoView({block:'nearest'});help(viText("Enter to open · ")+label('source')+' / '+label('definition')+viText(" Source · Tab Switch"));return;
  }
  follow=action==='bottom';mark(null);
  if(follow||action==='top')glideTo(follow?main.scrollHeight:0);
  else{
    const step=prefs.scrollStep||110,page=main.clientHeight*(prefs.pagePercent||65)/100;
    glideBy({down:step,up:-step,pageDown:page,pageUp:-page}[action]);
  }
});
const ro=new ResizeObserver(pinBottom);
ro.observe(rows);ro.observe(main);
send('ready');
})();
