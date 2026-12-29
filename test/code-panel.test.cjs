'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { registerCodePanel } = require('../src/chat/code-panel');

class Signal {
  handlers = new Set();
  event = fn => {
    this.handlers.add(fn);
    return { dispose: () => this.handlers.delete(fn) };
  };
  fire(value) { for (const fn of this.handlers) fn(value); }
  dispose() { this.handlers.clear(); }
}

function fixture() {
  const commands = [], ctx = { subscriptions: [] };
  let provider;
  const open = registerCodePanel({
    EventEmitter: Signal,
    commands: { executeCommand: async (...args) => { commands.push(args); } },
    window: { registerWebviewViewProvider(id, api) {
      assert.equal(id, 'vichat.codePanel');
      provider = api;
      return { dispose() {} };
    }}
  }, ctx);
  function resolve() {
    const message = new Signal(), closed = new Signal(), posts = [];
    const webview = {
      onDidReceiveMessage: message.event,
      postMessage: async data => { posts.push(data); return true; }
    };
    const view = { webview, visible:true, onDidDispose:closed.event };
    provider.resolveWebviewView(view);
    return { view, message, closed, posts };
  }
  return { open, resolve, commands };
}

test('The panel rejects delayed actions, hidden submits and replies to disposed cards', async () => {
  const {open,resolve,commands} = fixture();
  const events = [], first = open();
  first.webview.html = '<html lang="en">';
  const {view,message,closed,posts} = resolve();
  assert.deepEqual(view.webview.options.localResourceRoots, []);
  assert.ok(view.webview.html.includes(first.token));
  const next = open();
  next.webview.onDidReceiveMessage(m => events.push(m.type));
  next.webview.html = '<html lang="en">';
  await Promise.resolve();
  assert.equal(commands.filter(([name]) => name.endsWith('.focus')).length, 1);
  assert.ok(view.webview.html.includes(next.token));
  message.fire({type:'submit',session:first.token});
  view.visible = false;
  message.fire({type:'submit',session:next.token});
  message.fire({type:'ready',session:next.token});
  view.visible = true;
  message.fire({type:'submit',session:next.token});
  assert.deepEqual(events,['ready','submit']);
  assert.equal(await first.webview.postMessage('old'),false);
  assert.equal(await next.webview.postMessage('new'),true);
  assert.deepEqual(posts,['new']);
  closed.fire();
  assert.equal(await next.webview.postMessage('late'),false);
  assert.deepEqual(commands.at(-1),['setContext','vichat.codePanelOpen',false]);
});

test('Closing the composer before the view resolves cancels focus and discards the old HTML',async()=>{
  const {open,resolve,commands} = fixture();
  const first = open();
  first.webview.html = '<html lang="en">old';
  first.dispose();
  await Promise.resolve();
  const {view} = resolve();
  assert.equal(view.webview.html,undefined);
  assert.ok(!commands.some(([name])=>name.endsWith('.focus')));
});
