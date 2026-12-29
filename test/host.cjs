'use strict';
const v = require('vscode');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const manifest = require('../package.json');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(probe, label) {
  for (let attempt=0;attempt<80;attempt++) {
    const value=await probe();
    if (value) return value;
    await wait(100);
  }
  throw Error('Timed out waiting for ' + label);
}

exports.run = async function () {
  try {
    const id = manifest.publisher + '.' + manifest.name;
    const root = path.dirname(v.workspace.workspaceFolders[0].uri.fsPath);
    const ext = v.extensions.getExtension(id);
    assert.ok(ext);
    assert.equal(fs.realpathSync(ext.extensionPath),fs.realpathSync(path.join(root,'extension')));
    const config = v.workspace.getConfiguration('vichat');
    assert.equal(fs.realpathSync(config.get('codexPath')), fs.realpathSync(path.join(root,'codex')));
    assert.equal(config.get('openOnStartup'),false);
    assert.equal(config.get('inlineAccess'),'read');
    assert.equal(config.get('defaultAccess'),'read');
    assert.equal(config.get('confirmFullAccess'),true);
    const api = await ext.activate();
    const available = await v.commands.getCommands(true);
    for (const name of ['vichat.exportBackup','vichat.importBackup']) assert.ok(available.includes(name),name);
    const locale = process.env.VICHAT_TEST_LOCALE;
    assert.equal(v.env.language,locale);
    const {viText} = require(path.join(ext.extensionPath,'localization.js'));
    assert.equal(viText.locale,locale==='zh-cn'?'zh-CN':'en');
    assert.equal(config.get('inlineAnswerLanguage'),'ui');
    const labels = require(locale==='zh-cn'?'../package.nls.zh-cn.json':'../package.nls.json');
    const title = ext.packageJSON.contributes.commands.find(c=>c.command==='vichat.explain').title;
    assert.equal(title.value??title,labels['vichat.explain.title']);
    assert.equal(viText('Model'),labels['vichat.inline.model.title']);
    const translated = require('../l10n/bundle.l10n.zh-cn.json');
    // Language bundles are scoped to the extension, not this external test runner.
    const extensionApi = require('node:module').createRequire(path.join(ext.extensionPath,'main.js'))('vscode');
    assert.equal(extensionApi.l10n.t('Copy question'),locale==='zh-cn'?translated['Copy question']:'Copy question');
    const {selected} = require(path.join(ext.extensionPath,'inline-options.js'));
    const saved = {effort:'high',serviceTier:'priority',speedName:'stale',effortName:'stale'};
    const options = selected({globalState:{get:()=>saved}},'codex');
    assert.equal(options.effortName,viText('High'));
    assert.equal(options.speedName,viText('Fast'));
    assert.equal(saved.speedName,'stale');
    const {buildPrompt}=require(path.join(ext.extensionPath,'inline-prompt.js'));
    const prompt=buildPrompt({label:'sample',code:'1',doc:{languageId:'js'}},'Explain','ui');
    assert.ok(prompt.includes(locale==='zh-cn'?'Prefer Simplified Chinese.':'Prefer English.'));
    const commands = await v.commands.getCommands(true);
    for (const name of ['checkTools','explain','codeHistory','askDismiss','deleteCodeHistory','editorKeys']) {
      assert.ok(commands.includes('vichat.'+name),name);
    }
    const doc = await v.workspace.openTextDocument(path.join(root,'project/sample.js'));
    const editor = await v.window.showTextDocument(doc);
    // Wait for the test window before sending commands that depend on keyboard focus.
    await until(()=>v.window.state.focused&&v.window.activeTextEditor===editor,'the source window to gain focus');
    editor.selection = new v.Selection(0,0,0,5);
    const findComment = () => v.workspace.textDocuments.find(d=>d.uri.scheme==='comment'&&d.uri.authority==='vichat.ask');
    const insiders = !!ext.packageJSON.enabledApiProposals;
    let ready=false;
    const inset = require(path.join(ext.extensionPath, 'inset.js'));
    const original=inset.mount;
    if(insiders)inset.mount=(session,...args)=>{
      const ok=original(session,...args);
      assert.ok(ok&&!session.inset.docked);
      session.inset.webview.onDidReceiveMessage(m=>{if(m.type==='ready')ready=true});
      return ok;
    };
    try{await v.commands.executeCommand('vichat.explain')}finally{inset.mount=original}
    if(insiders){
      await until(()=>ready,'the authorized editor inset');
      assert.ok(!findComment());
      await v.commands.executeCommand('vichat.askDismiss');
    }else{
      await until(findComment,'the native comment editor');
      await until(()=>v.window.state.focused&&v.window.activeTextEditor?.document===findComment(),'comment focus');
      await v.commands.executeCommand('type',{text:'Explain the selected code.'});
      await until(()=>findComment()?.getText().length,'typed question');
      assert.equal(doc.getText(),'const sample = 1;\n');
      assert.equal(findComment().getText(),'Explain the selected code.');
      await v.commands.executeCommand('editor.action.submitComment');
      const folder = path.join(root,'profile/User/globalStorage',id,'inline-answers');
      const answer=await until(()=>{
        if(!fs.existsSync(folder))return;
        for(const file of fs.readdirSync(folder,{recursive:true})){
          if(file.endsWith('.json'))return JSON.parse(fs.readFileSync(path.join(folder,file),'utf8'));
        }
      },'the saved offline answer');
      assert.equal(answer.answer,'Offline reply');
      assert.equal(answer.question,'Explain the selected code.');
      assert.equal(answer.code,undefined);
      await v.commands.executeCommand('editor.action.hideHover');
      await v.window.showTextDocument(doc);
      const history = v.commands.executeCommand('vichat.codeHistory');
      await wait(600);
      await v.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
      await until(()=>v.window.activeTextEditor?.document.languageId==='markdown','history document');
      await history;
      assert.match(v.window.activeTextEditor.document.getText(),/Explain the selected code\.\n\nOffline reply/);
      await v.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
    }
    const result=await api.client.call('test/pid',{});
    assert.ok(result.pid);
    fs.writeFileSync(path.join(root,'passed'), 'VS Code '+v.version+' '+locale+' passed ('+
      (insiders?'Insiders composer and offline transport':'native question, offline answer, persistence and history')+').');
  } catch(e) { console.error('Test failed',e.stack); throw e; }
};
