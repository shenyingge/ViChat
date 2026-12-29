'use strict';
// Runs as a disposable test extension in a normal workbench. A development
// host can silently grant proposals that ordinary installations do not have.
const v = require('vscode');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function until(probe, label) {
  for (let i = 0; i < 120; i++) {
    if (probe()) return;
    await wait(100);
  }
  throw Error('Timed out waiting for ' + label);
}

async function run(root) {
  const trace = value => fs.appendFileSync(path.join(root,'events'),value+'\n');
  trace('starting');
  const ext = v.extensions.getExtension('shenyingge.vichat');
  assert.equal(fs.realpathSync(ext.extensionPath), fs.realpathSync(process.env.VICHAT_TEST_INSTALLED));
  assert.ok(!ext.packageJSON.enabledApiProposals?.includes('editorInsets'));
  await ext.activate();
  trace('activated');
  await wait(750);
  const config = v.workspace.getConfiguration('vichat');
  assert.equal(config.get('inlineComposer'), true);
  assert.equal(config.inspect('inlineComposer').globalValue, undefined);
  assert.equal(config.get('codexPath'), path.join(root, 'codex'));
  const load = name => require(path.join(ext.extensionPath, name));
  assert.equal(load('editor-insets.js'), null);
  const composer = load('inset.js'), history = load('code-history.js');
  const original = { mount: composer.mount, create: history.create };
  let input, card, ready, detail, list, latest, act;
  const events = [];
  events.push(v.window.onDidChangeActiveTextEditor(e=>trace('editor: '+e?.document.fileName)));
  composer.mount = (session, line, api) => {
    trace('mount');
    const mounted = original.mount(session, line, api);
    input = session;
    assert.ok(mounted && session.inset.docked);
    events.push(session.inset.webview.onDidReceiveMessage(m => {
      if (m.type === 'ready') ready = session;
    }));
    return mounted;
  };
  history.create = (editor, db, api) => original.create(editor, db, {
    ...api,
    openPanel() {
      trace('open card');
      card = api.openPanel();
      const listen = card.webview.onDidReceiveMessage;
      card.webview.onDidReceiveMessage = fn => {
        act = fn;
        return listen(fn);
      };
      const send = card.webview.postMessage;
      card.webview.postMessage = data => {
        if (data.detail) detail = data.detail;
        else list = data.items;
        return send(data);
      };
      return card;
    }
  });
  try {
    trace('opening sample');
    const doc = await v.workspace.openTextDocument(path.join(root, 'project/sample.txt'));
    trace('showing sample');
    const editor = await v.window.showTextDocument(doc);
    trace('sample visible');
    editor.selection = new v.Selection(0, 0, 0, 5);
    await v.commands.executeCommand('vichat.explain');
    await until(() => ready && ready === input, 'the installed composer');
    assert.ok(!v.workspace.textDocuments.some(d => d.uri.authority === 'vichat.ask'));
    trace('submit '+(editor===v.window.activeTextEditor)+' '+editor.selection.active.character);
    const submit = v.commands.executeCommand('vichat.askSubmit', { thread: input.thread, text: 'Explain this.' });
    await until(()=>detail, 'the answer');
    await submit;
    await until(() => detail && card, 'an answer card');
    assert.equal(detail.answer, 'Offline reply');
    assert.equal(detail.question, 'Explain this.');
    latest = card;
    const first = input;
    trace('follow');
    act({type:'follow'});
    await until(() => input !== first && ready === input, 'the follow-up composer');
    assert.equal(input.source.previous.question, detail.question);
    assert.deepEqual(input.files, []);
    trace('dismiss');
    await v.commands.executeCommand('vichat.askDismiss');
    await v.commands.executeCommand('vichat.codeHistory');
    await until(() => card !== latest && list?.length, 'the history panel');
    assert.equal(list[0].question, 'Explain this.');
    assert.equal(doc.getText(), 'const sample = 1;\n');
    await v.commands.executeCommand('vichat.codeHistory');
  } finally {
    composer.mount = original.mount;
    history.create = original.create;
    events.forEach(event => event.dispose());
  }
}

exports.activate = function (ctx) {
  const root = process.env.VICHAT_INSTALL_PROBE;
  if (!root || !process.env.VICHAT_TEST_INSTALLED ||
      !ctx.extensionPath.startsWith(path.join(root, 'extensions') + path.sep) ||
      v.workspace.workspaceFolders?.[0]?.uri.fsPath !== path.join(root, 'project')) return;
  run(root).then(() => fs.writeFileSync(path.join(root, 'passed'), 'ok'))
    .catch(error => fs.writeFileSync(path.join(root, 'failed'), error.stack))
    .finally(() => v.commands.executeCommand('workbench.action.quit'));
};
