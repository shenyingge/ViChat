'use strict';
const {viText}=require('./localization');
const v=require('vscode'),path=require('node:path');
const {window,workspace,commands}=v;
const controls=require('./inline-options');
const {names}=controls;
const createInset=require('./editor-insets');
const threads=require('./src/chat/code-thread');
const {inlineAccess,authorizeInline}=require('./inline-access');

function capture(editor,selection=editor.selection){
  const doc=editor.document;
  if(editor.selections.length!==1)throw Error(viText("Select a single continuous range."));
  const range=selection.isEmpty?doc.lineAt(selection.active.line).range:selection;
  const code=doc.getText(range);
  if(!code.trim())throw Error(viText("Select code or place the cursor on a line containing code."));
  if(code.length>24000)throw Error(viText("Selection exceeds 24,000 characters. Select a smaller range."));
  const folder=workspace.getWorkspaceFolder(doc.uri)?.uri;
  const cwd=folder?.scheme==='file'?folder.fsPath:doc.uri.scheme==='file'?path.dirname(doc.uri.fsPath):undefined;
  if(!cwd)throw Error(viText("Open a local project or save this file before asking about code."));
  const start=range.start.line+1,end=range.end.line+(range.end.character?1:0);
  const label=path.basename(doc.fileName)+' · L'+start+(end===start?'':'–'+end);
  return {doc,version:doc.version,range,code,cwd,label};
}

function register(ctx,current,confirmTrust){
  let running,card,history;
  const openPanel=require('./src/chat/code-panel').registerCodePanel(v,ctx);
  const placement=()=>threads.placement(workspace.getConfiguration('vichat'),!!createInset);
  const db=()=>require('./inline-store').store(ctx.globalStorageUri.fsPath);
  async function browse(){
    const editor=window.activeTextEditor;
    if(!workspace.isTrusted||editor?.document.uri.scheme!=='file')return;
    if(input?.native&&input.source.previous&&!input.busy&&!input.picking&&!input.document?.getText()&&!input.files.length)await dismiss();
    if(input)return void window.showInformationMessage(viText("Finish or dismiss the current inline question first."));
    if(history){history.dispose();history=null;return}
    clear();
    await commands.executeCommand('editor.action.hideHover');
    if((await commands.getCommands(true)).includes('vscode-neovim.send'))await commands.executeCommand('vscode-neovim.send','<Esc>');
    if(window.activeTextEditor!==editor||input||history)return;
    await showAnswer(editor);
  }
  async function showAnswer(editor,answer,mode=placement()){
    const view=require('./code-history').create(editor,db(),{
      openPanel:mode==='panel'?openPanel:undefined,
      panelOnly:mode==='panel',
      original:mode==='original',
      inlineAnswer:mode==='thread'?(item,range)=>explain({item,range,editor}):undefined,
      close:()=>{if(history===view)history=null},
      follow:async(item,range)=>explain({item,range,editor})
    });
    history=view;
    try{return await view.open(answer)}catch(e){view.dispose();throw e}
  }
  const context=value=>commands.executeCommand('setContext','vichat.explanation',value);
  function clear(){
    if(!card)return;
    card.dispose();card=undefined;void context(false);
  }
  function installCard(source,provider,text){
    clear();
    const {doc,version,range,label}=source;
    const md=new v.MarkdownString();
    md.appendMarkdown('**ViChat · '+names[provider]+'**　').appendText(label);
    md.appendMarkdown('\n\n'+text.replace(/!\[/g,'['));
    md.isTrusted=false;
    const disposables=[
      v.languages.registerHoverProvider({scheme:doc.uri.scheme,language:doc.languageId},{
        provideHover(document,pos){
          if(document!==doc||doc.version!==version||!range.contains(pos))return;
          return new v.Hover(md,range.intersection(doc.lineAt(pos.line).range));
        }
      }),
      workspace.onDidChangeTextDocument(e=>{if(e.document===doc&&doc.version!==version)clear()}),
      workspace.onDidCloseTextDocument(d=>{if(d===doc)clear()}),
      window.onDidChangeActiveTextEditor(e=>{void context(e?.document===doc&&range.contains(e.selection.active))}),
      window.onDidChangeTextEditorSelection(e=>{
        if(e.textEditor===window.activeTextEditor)void context(e.textEditor.document===doc&&range.contains(e.textEditor.selection.active));
      })
    ];
    card=v.Disposable.from(...disposables);
  }
  let input;
  async function dismiss(){
    const old=input;input=undefined;
    if(!old)return;
    const wasInput=window.activeTextEditor?.document===old.document;
    old.dispose();
    // Comment editors are separate text editors. Disposal is sent over IPC,
    // so wait until the source tab is active again before restoring Vim.
    if(wasInput&&window.activeTextEditor!==old.editor){
      await new Promise(resolve=>{
        const done=()=>{clearTimeout(timer);listener.dispose();resolve()};
        const listener=window.onDidChangeActiveTextEditor(e=>{if(e&&e.document!==old.document)done()});
        const timer=setTimeout(done,600);
      });
    }
    if(window.activeTextEditor!==old.editor||input)return;
    await commands.executeCommand('workbench.action.focusActiveEditorGroup');
    // VSCode Neovim overrides "type" even in embedded editors. Return to
    // normal mode after focus has transferred back to the source buffer.
    if(old.insert&&window.activeTextEditor===old.editor&&!input){
      await commands.executeCommand('vscode-neovim.lua', "vim.cmd('stopinsert')");
    }
  }
  async function focusReply(s){
    if(!s?.native||s.busy||s.picking||!workspace.isTrusted||s.source.doc.isClosed)return;
    const here=window.activeTextEditor;
    if(here!==s.editor&&here?.document!==s.document)return;
    s.thread.collapsibleState=v.CommentThreadCollapsibleState.Expanded;
    await commands.executeCommand('workbench.action.focusActiveEditorGroup');
    await wait(60);
    if(input!==s||window.activeTextEditor!==s.editor||!window.state.focused)return;
    const range=s.thread.range;
    if(s.editor.selection.end.line!==range.end.line){
      s.editor.selection=new v.Selection(range.start,range.end);
      await wait(50);
    }
    if(input!==s||window.activeTextEditor!==s.editor)return;
    await commands.executeCommand('workbench.action.focusCommentOnCurrentLine');
    if(input===s&&window.activeTextEditor===s.editor)await commands.executeCommand('widgetNavigation.focusNext');
  }
  async function explain(follow){
    const editor=window.activeTextEditor;
    if(!workspace.isTrusted||!editor)return;
    if(follow&&follow.editor!==editor)return;
    const mode=placement();
    history?.dispose();
    const source=capture(editor,follow?.range);
    if(follow)source.previous=follow.item;
    const config=workspace.getConfiguration('vichat');
    const selected=config.get('inlineProvider','codex');
    const provider=follow?.item.provider||controls.resolve(selected,current);
    if(!Object.hasOwn(names,provider))throw Error(viText("Select an available agent for this question."));
    const access=inlineAccess(config);
    await dismiss();
    // VSCode Neovim may run in a separate extension host. Its commands
    // are available across hosts even when getExtension cannot see it.
    const available=await commands.getCommands(true);
    const insert=available.includes('vscode-neovim.send')&&available.includes('vscode-neovim.lua');
    if(window.activeTextEditor!==editor||source.version!==source.doc.version)return;
    // Keep the request range separate from the one-line UI anchor.
    const anchor=source.doc.lineAt(source.range.start.line).range;
    editor.revealRange(anchor,v.TextEditorRevealType.InCenter);
    if(insert)await commands.executeCommand('vscode-neovim.send','<Esc>');
    if(mode==='original'||mode==='inset'||mode==='panel'){
      const session={editor,source,provider,access,insert,mode,prefs:controls.selected(ctx,provider)};
      const alive=()=>input===session&&workspace.isTrusted&&!source.doc.isClosed;
      const mounted=require('./inset').mount(session,anchor.start.line-1,{
        alive,openPanel,panelOnly:mode==='panel',close:()=>{if(input===session)return dismiss()},
        catalog:signal=>controls.catalog(session,(c,path)=>confirmTrust(c,path,alive),signal),
        choose:(kind,pick)=>controls.choose(ctx,session,kind,current,(c,path)=>confirmTrust(c,path,alive),alive,pick),
        submit:text=>{if(alive())return submit({thread:session.thread,text})}
      });
      if(mounted){input=session;return}
      if(mode==='original')throw threads.originalUnavailable();
    }
    // The built-in focus command matches the selection's last line to the
    // thread glyph. Keep the original text (including any trailing newline)
    // in the request, but place the thread below the final selected line.
    const {start,end}=source.range;
    const last=end.line>start.line&&!end.character?source.doc.lineAt(end.line-1).range.end:end;
    const attached=new v.Range(start,last);
    if(editor.selection.end.line!==last.line)editor.selection=new v.Selection(start,last);
    const owner=v.comments.createCommentController('vichat.ask','ViChat');
    owner.options={prompt:viText("Ask ")+names[provider]+viText(" about this code"),placeHolder:viText("Type a question · Enter to send · Shift+Enter for a new line · Esc to cancel")};
    // Wait for the embedded editor's model to exist before routing keyboard focus.
    const opened=workspace.onDidOpenTextDocument(d=>{
      if(d.uri.scheme!=='comment'||d.uri.authority!=='vichat.ask')return;
      if(input?.thread!==thread)return;
      if(input.document&&!input.document.isClosed)return;
      const first=!input.document;
      input.document=d;
      if(!first||input.busy)return;
      const active=()=>input?.thread===thread&&window.activeTextEditor===editor;
      setTimeout(async()=>{
        if(!active())return;
        try{
          await commands.executeCommand('workbench.action.focusCommentOnCurrentLine');
          if(!active())return;
          await commands.executeCommand('widgetNavigation.focusNext');
          if(input?.thread===thread)editor.revealRange(source.doc.lineAt(last.line).range,v.TextEditorRevealType.InCenter);
        }catch(e){if(active()){await dismiss();void window.showErrorMessage('ViChat · '+e.message)}}
      },30);
    });
    // Start accepting text only once the embedded editor actually has focus.
    const focus=window.onDidChangeActiveTextEditor(e=>{
      if(!insert||!e||input?.thread!==thread||input.document!==e.document)return;
      void commands.executeCommand('vscode-neovim.lua', "vim.cmd('startinsert')").then(undefined,()=>{});
    });
    const thread=owner.createCommentThread(source.doc.uri,attached,[]);

    thread.collapsibleState=v.CommentThreadCollapsibleState.Expanded;
    const close=workspace.onDidCloseTextDocument(d=>{if(d===source.doc&&input?.thread===thread)dismiss()});
    const change=workspace.onDidChangeTextDocument(e=>{
      if(input?.thread===thread&&input.native&&e.document===source.doc&&source.doc.version!==source.version){
        const draft=input.busy?'':input.document?.getText();
        input.controller?.abort('changed');
        void dismiss();
        const message=viText('The selection changed. Select the code again.');
        if(draft)offerCopy(message,draft);
        else void window.showInformationMessage(message);
      }
    });
    input={editor,source,thread,provider,access,insert,files:[],prefs:controls.selected(ctx,provider),
      dispose(){this.native?.dispose();this.controller?.abort();change.dispose();this.cancelCatalog?.();opened.dispose();focus.dispose();close.dispose();thread.dispose();owner.dispose()}};
    if(mode==='legacy')controls.label(input);
    else input.native=threads.create(v,input,names,controls.label);
  }
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function adjust(kind,reply){
    const s=input;
    if(!s||s.picking||s.busy||!s.document||!workspace.isTrusted)return;
    const click=reply?.thread===s.thread;
    if(!click&&reply!==s.thread&&window.activeTextEditor?.document!==s.document)return;
    const alive=()=>input===s&&workspace.isTrusted&&!s.source.doc.isClosed&&!s.document.isClosed;
    const draft=click?reply.text:s.document.getText();
    const caret=s.caret;
    s.picking=true;
    try{
      if(kind==='files')await threads.manageFiles(v,s,alive);
      else await controls.choose(ctx,s,kind,current,(c,path)=>confirmTrust(c,path,alive),alive);
      if(alive())s.native?.refresh();
    }finally{
      // VS Code resets the form after the action resolves. Only restore the
      // original comment buffer, never a source editor or a replacement input.
      setTimeout(async()=>{
        try{
          if(!alive())return;
          if(click&&draft&&!s.document.getText()){
            const change=new v.WorkspaceEdit();
            change.insert(s.document.uri,new v.Position(0,0),draft);
            if(!await workspace.applyEdit(change))throw Error(viText("Could not restore the question draft."));
          }
          if(!alive()||!window.state.focused)return;
          const here=window.activeTextEditor;
          if(here&&here!==s.editor&&here.document!==s.document)return;
          if(here===s.editor)await commands.executeCommand('workbench.action.focusCommentOnCurrentLine');
          if(!alive())return;
          await commands.executeCommand('widgetNavigation.focusNext');
          await wait(65);
          const target=window.activeTextEditor;
          if(!alive()||target?.document!==s.document)return;
          if(caret&&s.document.getText()===draft)target.selection=caret;
          if(s.insert)await commands.executeCommand('vscode-neovim.lua', "if vim.api.nvim_buf_get_name(0):match('^comment://vichat%.ask/') then vim.cmd('startinsert') end");
        }catch(e){if(alive())void window.showErrorMessage('ViChat · '+e.message)}
        finally{s.picking=false}
      },click?80:20);
    }
  }
  function offerCopy(message,question){
    const copy=v.l10n.t('Copy question');
    void window.showErrorMessage('ViChat · '+message,copy).then(action=>{
      if(action===copy)return v.env.clipboard.writeText(question);
    });
  }
  async function submit(reply){
    if(!input||reply?.thread!==input.thread||typeof reply.text!=='string')return;
    if(input.picking||input.busy)return;
    const session=input;
    const {editor,source,provider,access,prefs,files}=session;
    const {doc,version,code,cwd,label,range}=source;
    const valid=()=>workspace.isTrusted&&!doc.isClosed&&doc.version===version;
    const current=()=>input===session&&valid();
    session.picking=true;
    let allowed=false;
    try{
      allowed=await authorizeInline(session,current,async(agent,directory)=>{
        const allow=v.l10n.t('Allow once');
        const choice=await window.showWarningMessage(
          v.l10n.t('Give {0} full access for this question?',names[agent]),
          {modal:true,detail:v.l10n.t('Working directory: {0}\nThe agent can edit files outside this folder, run commands and use the network without further approval.',directory)},
          allow);
        return choice===allow;
      });
    }finally{session.picking=false}
    if(!allowed||!current()){
      if(input===session&&!valid())throw Error(viText('The selection changed. Select the code again.'));
      if(current()&&!session.inset&&reply.text){
        // VS Code clears the native comment form after a submit action returns.
        setTimeout(async()=>{
          const draft=session.document;
          if(!current()||!draft||draft.isClosed||draft.getText())return;
          const edit=new v.WorkspaceEdit();
          edit.insert(draft.uri,new v.Position(0,0),reply.text);
          try{await workspace.applyEdit(edit)}catch(e){void window.showErrorMessage(e.message)}
        },80);
      }
      return;
    }
    const question=reply.text.trim()||viText("Explain how this code works.");
    if(!session.native)await dismiss();
    if(!valid())throw Error(viText('The selection changed. Select the code again.'));
    const config=workspace.getConfiguration('vichat');
    const {buildPrompt,timeoutMs}=require('./inline-prompt');
    const body=buildPrompt(source,question,config.get('inlineAnswerLanguage','ui'));
    const prompt=files?.length?require('./attachments').inputs(body,files)[0].text:body;
    const ctl=new AbortController(),{signal}=ctl;
    running?.abort();running=ctl;
    const native=session.native;
    if(native){
      session.busy=true;
      session.controller=ctl;
      native.start(question);
    }
    const present=()=>current()&&session.controller===ctl;
    const onText=native?text=>{if(present()&&!signal.aborted)native.stream(text)}:undefined;
    let failure,completed;
    const limit=timeoutMs(config);
    const timer=setTimeout(()=>ctl.abort('timeout'),limit);
    const trust=(s,reported)=>confirmTrust(s,reported,()=>{
      const active=window.activeTextEditor;
      return !signal.aborted&&valid()&&(active===editor||(native&&present()&&active?.document===session.document));
    });
    try{
      const text=await window.withProgress({location:v.ProgressLocation.Notification,cancellable:true,title:names[provider]+viText(" · Answering ")+label},async (_,token)=>{
        const cancel=token.onCancellationRequested(()=>ctl.abort());
        if(token.isCancellationRequested)ctl.abort();
        try{
          return await require('./analysis').analyze({provider,prompt,cwd,trust,access,onText,
            model:prefs.model,effort:prefs.effort,serviceTier:prefs.serviceTier,modelOptions:prefs.modelOptions},signal);
        }finally{cancel.dispose()}
      });
      clearTimeout(timer);
      signal.throwIfAborted();
      if(!valid())return void window.showInformationMessage(viText("ViChat · The source changed. The previous answer was discarded."));
      const result={question,answer:text,provider,start:range.start.line,column:range.start.character};
      let saved;
      if(doc.uri.scheme==='file'&&workspace.getConfiguration('vichat').get('saveCodeHistory',true)){
        try{
          saved=await db().save(doc.uri.toString(),{...result,code});
        }catch{void window.showWarningMessage(viText("Could not save this answer to local file history."))}
      }
      if(native){
        if(present()&&!signal.aborted){
          const item=saved||{...result,time:Date.now(),lines:range.end.line-range.start.line+(range.end.character?1:0)};
          completed={...item,range};
        }
        return;
      }
      if(!valid()||signal.aborted||history)return;
      if(createInset||session.inset){
        let target=editor;
        if(input||window.activeTextEditor!==editor||!range.contains(editor.selection.active)){
          const action=await window.showInformationMessage('ViChat · '+label+viText(" · Answer ready."),viText("View answer"));
          if(!action||!valid()||signal.aborted||input||history)return;
          target=await window.showTextDocument(doc,{preview:false});
          if(!valid()||signal.aborted||input||history||window.activeTextEditor!==target)return;
        }
        clear();
        const item=saved||{...result,time:Date.now(),lines:range.end.line-range.start.line+(range.end.character?1:0)};
        if(await showAnswer(target,{...item,range},session.mode||'inset'))return;
      }
      // Older hosts without editorInsets still have a native hover.
      installCard(source,provider,text);
      if(input||window.activeTextEditor!==editor||!range.contains(editor.selection.active)){
        void window.showInformationMessage('ViChat · '+label+viText(" · Answer ready. Hover over the original code to read it."));return;
      }
      await context(true);
      await commands.executeCommand('editor.action.hideHover');
      if(!input&&valid()&&window.activeTextEditor===editor&&range.contains(editor.selection.active))
        await commands.executeCommand('editor.action.showHover',{focus:'autoFocusImmediately'});
    }catch(e){
      if(signal.aborted&&signal.reason!=='timeout')return;
      const message=signal.reason==='timeout'
        ?v.l10n.t('No answer within {0} seconds. Adjust vichat.inlineTimeout if needed.',limit/1000)
        :e.message;
      failure=message;
      offerCopy(message,question);
    }finally{
      clearTimeout(timer);
      if(running===ctl)running=undefined;
      if(native&&present()){
        session.controller=undefined;
        session.busy=false;
        native.finish(completed,failure);
      }
    }
  }
  const handle=fn=>async arg=>{try{await fn(arg)}catch(e){void window.showErrorMessage('ViChat · '+e.message)}};
  ctx.subscriptions.push(
    window.onDidChangeTextEditorSelection(e=>{
      if(input&&!input.picking&&e.textEditor.document===input.document)input.caret=e.selections[0];
    }),
    ...require('./package.json').contributes.commands
      .filter(({command})=>command.startsWith('vichat.inline.'))
      .map(({command})=>commands.registerCommand(command,handle(reply=>adjust(command.split('.')[2],reply)))),
    commands.registerCommand('vichat.explain',handle(()=>explain())),
    commands.registerCommand('vichat.codeHistory',handle(browse)),
    commands.registerCommand('vichat.deleteCodeHistory',handle(async()=>{
      const doc=window.activeTextEditor?.document;
      if(!workspace.isTrusted||doc?.uri.scheme!=='file')return;
      history?.dispose();
      await require('./history-removal').removeHistory(v,db(),doc);
    })),
    commands.registerCommand('vichat.askSubmit',handle(submit)),
    commands.registerCommand('vichat.replyInline',handle(arg=>{
      if(input?.native&&(arg===input.thread||arg?.thread===input.thread))return focusReply(input);
    })),
    commands.registerCommand('vichat.askDismiss',arg=>{
      if(!arg||arg===input?.thread||arg.thread===input?.thread)return dismiss();
    }),
    commands.registerCommand('vichat.stopInline',arg=>{
      if(input?.native&&(arg===input.thread||arg?.thread===input.thread))input.controller?.abort();
    }),
    commands.registerCommand('vichat.expandAnswer',handle(async arg=>{
      const s=input;
      if(!s?.native||s.busy||s.picking||!s.source.previous||(arg!==s.thread&&arg?.thread!==s.thread))return;
      if(s.document?.getText()||s.files.length)return void window.showInformationMessage(viText("Finish or dismiss the current inline question first."));
      await dismiss();
      if(workspace.isTrusted&&!input&&!history&&window.activeTextEditor===s.editor&&s.source.doc.version===s.source.version)
        await showAnswer(s.editor,{...s.source.previous,range:s.source.range},'panel');
    })),
    {dispose(){history?.dispose();input?.dispose();input=undefined;running?.abort();clear()}});
}
module.exports={register};
