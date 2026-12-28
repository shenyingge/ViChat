'use strict';
const v = require('vscode');
const { workspace } = v;
const keymap = require('./keymap');
const preferences = () => keymap.read(workspace.getConfiguration?.('vichat'));
const changed = (e) => e.affectsConfiguration('vichat.shortcuts') || e.affectsConfiguration('vichat.reading');
function activate(ctx) {
  const activateChat = () => require('./src/chat/controller').activateChat(ctx, preferences, changed);
  require('./cli-paths').register(v, ctx);
  require('./native-keys').watch(ctx);
  require('./reader').activate(ctx);
  const api = {
    extendMarkdownIt(md) {
      if (!watching) {
        watching = true;
        ctx.subscriptions.push(
          keymap.onKeys(() => v.commands.executeCommand('markdown.preview.refresh').then(undefined, () => {}))
        );
        ctx.subscriptions.push(
          workspace.onDidChangeConfiguration((e) => {
            if (changed(e)) v.commands.executeCommand('markdown.preview.refresh').then(undefined, () => {});
          })
        );
      }
      return keymap.extendMarkdownIt(md, preferences);
    }
  };
  let watching = false;
  if (workspace.isTrusted === false) {
    ctx.subscriptions.push(workspace.onDidGrantWorkspaceTrust(() => activateChat()));
    return api;
  }
  return Object.assign(activateChat() || {}, api);
}
module.exports = { activate };
