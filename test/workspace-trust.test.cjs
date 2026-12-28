'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('Restricted startup defers the entire chat controller until the trust event', () => {
  let grant;
  const seen = [];
  const ctx = { subscriptions: [] };
  const workspace = {
    isTrusted: false,
    onDidGrantWorkspaceTrust: callback => { grant = callback; return 'listener'; }
  };
  const modules = {
    vscode: { workspace },
    './keymap': {},
    './cli-paths': { register: () => seen.push('paths') },
    './native-keys': { watch: () => seen.push('keys') },
    './reader': { activate: () => seen.push('reader') },
    './src/chat/controller': { activateChat: context => {
      assert.equal(context, ctx);
      assert.ok(workspace.isTrusted);
      seen.push('chat');
    }}
  };
  const api = { exports: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve('../main.js'), 'utf8'), {
    module: api,
    require(name) {
      assert.ok(modules[name], name);
      if (name === './src/chat/controller') assert.ok(workspace.isTrusted);
      return modules[name];
    }
  });
  assert.equal(typeof api.exports.activate(ctx).extendMarkdownIt, 'function');
  assert.deepEqual(ctx.subscriptions, ['listener']);
  assert.deepEqual(seen, ['paths', 'keys', 'reader']);
  workspace.isTrusted = true;
  grant();
  assert.deepEqual(seen, ['paths', 'keys', 'reader', 'chat']);
});
