'use strict';
const { randomUUID } = require('node:crypto');
const { viText } = require('../../localization');

// A single contributed view hosts successive composers and history cards.
// Each document gets a fresh token so a delayed submit cannot cross sessions.
function registerCodePanel(v, ctx) {
  const id = 'vichat.codePanel';
  const visible = value => v.commands.executeCommand('setContext', 'vichat.codePanelOpen', value);
  let view, current;
  function install() {
    if (!view || !current?.html) return;
    view.webview.html = current.html;
  }
  const provider = {
    resolveWebviewView(next) {
      view = next;
      next.webview.options = { enableScripts: true, localResourceRoots: [] };
      const incoming = next.webview.onDidReceiveMessage(message => {
        if (view === next && current && message?.session === current.token &&
            (next.visible || message.type === 'ready')) current.messages.fire(message);
      });
      next.onDidDispose(() => {
        incoming.dispose();
        if (view !== next) return;
        view = undefined;
        current?.dispose();
      });
      install();
    }
  };
  ctx.subscriptions.push(v.window.registerWebviewViewProvider(id, provider, {
    webviewOptions: { retainContextWhenHidden: true }
  }), { dispose() { current?.dispose(); } });

  return function open() {
    current?.dispose();
    const messages = new v.EventEmitter(), closed = new v.EventEmitter();
    const slot = current = {
      token: randomUUID(), messages, docked: true,
      onDidDispose: closed.event,
      webview: {
        onDidReceiveMessage: messages.event,
        postMessage: data => current === slot && view ? view.webview.postMessage(data) : Promise.resolve(false),
        set html(html) {
          if (current !== slot) return;
          slot.html = html.replace('<html ', '<html data-session="' + slot.token + '" ');
          install();
          reveal().catch(error => {
            if (current !== slot) return;
            slot.dispose();
            void v.window.showErrorMessage(viText("Could not open the ViChat panel. ")+error.message);
          });
        }
      },
      dispose() {
        if (current !== slot) return;
        current = undefined;
        if (view) view.webview.html = '';
        void visible(false);
        closed.fire();
        closed.dispose();
        messages.dispose();
      }
    };
    async function reveal() {
      await visible(true);
      if (current === slot) await v.commands.executeCommand(id + '.focus');
    }
    return slot;
  };
}
module.exports = { registerCodePanel };
