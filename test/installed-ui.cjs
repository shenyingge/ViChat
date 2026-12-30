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
  if (process.env.VICHAT_TEST_ORIGINAL) return originalCards(root, ext, trace);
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
    editor.selection = new v.Selection(0, 0, 1, 5);
    await until(() => editor.selection.active.line === 1, 'the multi-line selection');
    const native = load('src/chat/code-thread.js');
    const create = native.create;
    let session, streamed = false;
    native.create = (api, state, ...args) => {
      session = state;
      const ui = create(api, state, ...args);
      const stream = ui.stream;
      ui.stream = text => {
        if (text === 'Offline reply') streamed = true;
        stream(text);
      };
      return ui;
    };
    assert.equal(config.get('codeChatLocation'), 'inline');
    assert.equal(config.inspect('codeChatLocation').globalValue, undefined);
    await config.update('codeChatLocation','original',v.ConfigurationTarget.Global);
    await until(() => v.workspace.getConfiguration('vichat').get('codeChatLocation') === 'original', 'original preference');
    const placement = native.placement;
    const warnings = [];
    try {
      native.placement = (...args) => {
        try { return placement(...args); }
        catch (error) { warnings.push(error.message); throw error; }
      };
      await v.commands.executeCommand('vichat.explain');
      await v.commands.executeCommand('vichat.codeHistory');
      assert.equal(warnings.length, 2);
      assert.ok(warnings.every(message => message.includes('shenyingge.vichat')));
      assert.ok(!session && !input && !card);
    } finally {
      native.placement = placement;
      await v.commands.executeCommand('notifications.clearAll');
      await config.update('codeChatLocation',undefined,v.ConfigurationTarget.Global);
      await until(() => v.workspace.getConfiguration('vichat').get('codeChatLocation') === 'inline', 'automatic placement');
    }
    trace('default inline');
    try {
      await v.commands.executeCommand('vichat.explain');
      await until(() => session?.document && !session.document.isClosed, 'the installed comment input');
      assert.equal(session.thread.range.start.line, 0);
      assert.equal(session.thread.range.end.line, 1);
      assert.equal(session.source.code, 'const sample = 1;\nconst');
      assert.ok(!input && !card);
      const thread = session.thread;
      await until(() => v.window.activeTextEditor?.document === session.document, 'comment focus');
      await v.commands.executeCommand('type', { text: 'First inline question' });
      await until(() => session.document.getText() === 'First inline question', 'the typed question');
      trace('submit native');
      await v.commands.executeCommand('editor.action.submitComment');
      await until(() => session.source.previous && !session.busy, 'the first inline reply');
      assert.equal(session.source.previous.question, 'First inline question');
      assert.equal(thread.comments[1].body.value, 'Offline reply');
      assert.equal(thread.comments[1].body.isTrusted, false);
      assert.ok(streamed && thread.canReply && !input && !card);
      assert.equal(doc.getText(), 'const sample = 1;\nconst other = 2;\n');
      trace('inline follow');
      await wait(350);
      await v.commands.executeCommand('vichat.replyInline', thread);
      await until(() => v.window.activeTextEditor?.document === session.document, 'reply input focus');
      assert.equal(session.document.getText(), '');
      await v.commands.executeCommand('type', {text:'Second inline question'});
      await until(() => session.document.getText() === 'Second inline question', 'typed follow-up');
      await v.commands.executeCommand('editor.action.submitComment');
      await until(() => thread.comments.length === 4 && !session.busy, 'the second inline reply');
      assert.equal(session.thread, thread);
      assert.equal(session.source.previous.question, 'Second inline question');
      assert.equal(thread.comments[3].body.value, 'Offline reply');
      assert.deepEqual(session.files, []);
      assert.ok(!input && !card);
      trace('interrupt');
      const holding = v.commands.executeCommand('vichat.askSubmit', {thread, text:'Hold this reply'});
      await until(() => thread.comments.at(-1)?.body.value === 'Partial offline reply', 'streamed text');
      assert.equal(thread.canReply, false);
      await v.commands.executeCommand('vichat.askSubmit', {thread, text:'Overlapping question'});
      await v.commands.executeCommand('vichat.stopInline', thread);
      await holding;
      await until(() => !session.busy && thread.canReply, 'stop and recover');
      assert.equal(thread.comments.length, 6);
      assert.equal(session.source.previous.question, 'Second inline question');
      assert.ok(!thread.comments.some(row => row.body.value === 'Partial offline reply'));
      await v.commands.executeCommand('vichat.askDismiss');
      await v.window.showTextDocument(doc);
      trace('native history');
      const recalled = v.commands.executeCommand('vichat.codeHistory');
      await wait(600);
      await v.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
      await recalled;
      await until(() => session.thread !== thread, 'the reopened inline history');
      assert.equal(session.source.previous.question, 'Second inline question');
      assert.equal(session.thread.comments[1].body.value, 'Offline reply');
      assert.equal(session.source.code, 'const sample = 1;\nconst');
      trace('unsaved');
      await config.update('saveCodeHistory',false,v.ConfigurationTarget.Global);
      await until(() => !v.workspace.getConfiguration('vichat').get('saveCodeHistory'), 'disable saving');
      await v.commands.executeCommand('vichat.askSubmit',{thread:session.thread,text:'Temporary reply'});
      assert.equal(session.source.previous.question,'Temporary reply');
      await v.commands.executeCommand('vichat.askDismiss');
      await config.update('saveCodeHistory',true,v.ConfigurationTarget.Global);
      await until(() => v.workspace.getConfiguration('vichat').get('saveCodeHistory'), 'enable saving');
    } finally {
      native.create = create;
    }
    trace('explicit panel');
    await config.update('codeChatLocation', 'panel', v.ConfigurationTarget.Global);
    await until(() => v.workspace.getConfiguration('vichat').get('codeChatLocation') === 'panel', 'panel preference');
    await v.window.showTextDocument(doc);
    editor.selection = new v.Selection(0,0,0,5);
    await v.commands.executeCommand('vichat.explain');
    await until(() => ready && ready === input, 'the installed composer');
    assert.ok(!v.window.activeTextEditor?.document.uri.authority.startsWith('vichat.ask'));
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
    assert.equal(list.length,3);
    assert.deepEqual(new Set(list.map(item=>item.question)),
      new Set(['Explain this.','First inline question','Second inline question']));
    assert.equal(doc.getText(), 'const sample = 1;\nconst other = 2;\n');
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

// Observe real inset creation and messages without substituting the host API.
async function originalCards(root, ext, trace) {
  assert.ok(ext.packageJSON.enabledApiProposals?.includes('editorInsets'), 'Missing editorInsets grant');
  await ext.activate();
  const config = v.workspace.getConfiguration('vichat');
  assert.equal(config.get('codexPath'), path.join(root, 'codex'));
  const adapter = require.resolve(path.join(ext.extensionPath, 'editor-insets.js'));
  const createInset = require(adapter);
  assert.equal(typeof createInset, 'function');
  const slots = [];
  require.cache[adapter].exports = (editor, line, height, options) => {
    const inset = createInset(editor, line, height, options);
    const slot = { line, height };
    slots.push(slot);
    trace('editor inset at ' + line);
    const view = inset.webview;
    return {
      onDidDispose: inset.onDidDispose.bind(inset),
      dispose: () => inset.dispose(),
      webview: {
        set html(html) { slot.html = html; view.html = html; },
        postMessage(data) {
          if (data.type !== 'focus') slot.data = data;
          return view.postMessage(data);
        },
        onDidReceiveMessage(fn) {
          slot.act = fn;
          return view.onDidReceiveMessage(fn);
        }
      }
    };
  };
  try {
    const doc = await v.workspace.openTextDocument(path.join(root, 'project/sample.txt'));
    const editor = await v.window.showTextDocument(doc);
    await wait(400);
    editor.selection = new v.Selection(1, 0, 1, 10);
    await until(() => editor.selection.start.line === 1, 'second line');
    await v.commands.executeCommand('vichat.explain');
    await until(() => slots[0]?.data?.type === 'state', 'original composer');
    const first = slots[0];
    assert.equal(first.line, 0);
    assert.equal(first.data.label, 'sample.txt · L2');
    assert.ok(first.html.includes('class="composer'));
    assert.ok(!first.html.includes('id="sourceBar"'));
    trace('original composer ready');
    first.act({ type:'submit', text:'Original question' });
    await until(() => slots[1]?.data?.detail, 'original answer');
    const answer = slots[1];
    assert.equal(answer.line, 0);
    assert.ok(answer.height * (editor.options.lineHeight || 20) >= 230, 'short files need space for the answer');
    assert.equal(answer.data.detail.question, 'Original question');
    assert.equal(answer.data.detail.answer, 'Offline reply');
    assert.match(answer.data.detail.html, /Offline reply/);
    assert.equal(doc.getText(editor.selection), 'const othe');
    trace('answer and selection verified');
    answer.act({type:'follow'});
    await until(() => slots[2]?.data?.follow === 'Original question', 'original follow-up');
    assert.equal(slots[2].line, 0);
    slots[2].act({ type:'submit', text:'Follow-up question' });
    await until(() => slots[3]?.data?.detail, 'follow-up answer');
    assert.equal(slots[3].line, 0);
    assert.equal(slots[3].data.detail.question, 'Follow-up question');
    slots[3].act({type:'list'});
    await until(() => slots[3].data?.items?.length === 2, 'original file history');
    const item = slots[3].data.items.find(i => i.question === 'Original question');
    slots[3].act({type:'open', id:item.id, view:{}});
    await until(() => slots[3].data?.detail?.question === 'Original question', 'original history card');
    slots[3].act({type:'close'});
    await wait(350);
    await config.update('codeChatLocation', 'original', v.ConfigurationTarget.Global);
    await until(() => v.workspace.getConfiguration('vichat').get('codeChatLocation') === 'original', 'original preference');
    editor.selection = new v.Selection(0, 0, 1, 5);
    await v.commands.executeCommand('vichat.explain');
    await until(() => slots[4]?.data?.type === 'state', 'first-line composer');
    assert.equal(slots[4].line, -1);
    assert.equal(slots[4].data.label, 'sample.txt · L1–2');
    slots[4].act({type:'submit',text:'First line question'});
    await until(() => slots[5]?.data?.detail, 'first-line answer');
    assert.equal(slots[5].line, -1);
    assert.equal(slots[5].data.detail.answer, 'Offline reply');
    slots[5].act({type:'close'});
    await wait(350);
    await v.commands.executeCommand('vichat.codeHistory');
    await until(() => slots[6]?.data?.items?.length === 3, 'strict original history');
    await v.commands.executeCommand('vichat.codeHistory');
    assert.equal(doc.getText(), 'const sample = 1;\nconst other = 2;\n');
    assert.equal(doc.isDirty, false);
    trace('follow-up, history and first-line anchor verified');
  } finally {
    require.cache[adapter].exports = createInset;
  }
}
