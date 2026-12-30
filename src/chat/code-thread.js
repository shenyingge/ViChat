'use strict';
const { viText } = require('../../localization');

function originalUnavailable() {
  return Error(viText('Original cards require the ViChat Insiders VSIX. In VS Code Insiders, add shenyingge.vichat to enable-proposed-api in Configure Runtime Arguments, then fully quit and reopen Insiders.'));
}

function placement(config, hasInset) {
  const location = config.get('codeChatLocation', 'inline');
  // An explicit request for the original cards takes precedence over the legacy switch.
  if (location === 'original') {
    if (!hasInset) throw originalUnavailable();
    return 'original';
  }
  if (!config.get('inlineComposer', true)) return 'legacy';
  if (location === 'panel') return 'panel';
  return hasInset ? 'inset' : 'thread';
}

async function attachFiles(v, session, alive) {
  const attachments = require('../../attachments');
  const paths = await v.window.showOpenDialog({
    canSelectMany: true, canSelectFolders: false, openLabel: viText('Attach text or PDF')
  });
  const next = [...session.files];
  for (const uri of paths || []) {
    if (!alive() || uri.scheme !== 'file') continue;
    const file = await attachments.local(uri.fsPath);
    if (!alive()) return;
    if (file.url) throw Error(viText('Inline questions accept text and PDF files. Use the sidebar for images.'));
    attachments.add(next, file);
  }
  if (alive()) session.files = next;
}

async function manageFiles(v, session, alive) {
  if (session.files.length) {
    const choice = await v.window.showQuickPick([
      { label: viText('Attach text or PDF') },
      ...session.files.map(file => ({ label: viText('Remove') + ' · ' + file.name, id: file.id }))
    ], { title: viText('Attachments') });
    if (!choice || !alive()) return;
    if (choice.id) {
      session.files = session.files.filter(file => file.id !== choice.id);
      return;
    }
  }
  await attachFiles(v, session, alive);
}

// Keep only the latest exchange as prompt context. Older rows are display-only.
function create(v, session, names, label) {
  const { thread, source } = session;
  const rows = [];
  let pending, timer, closed = false;
  function row(name, text, markdown = false) {
    const body = new v.MarkdownString();
    body.isTrusted = false;
    body.supportHtml = false;
    if (markdown) body.appendMarkdown(text.replace(/!\[/g, '['));
    else body.appendText(text);
    return { author: { name }, body, mode: v.CommentMode.Preview };
  }
  function refresh() {
    if (closed) return;
    label(session);
    if (pending) thread.contextValue += 'working:';
    else if (source.previous) thread.contextValue += 'answered:';
    if (session.files.length) thread.label += ' · ' + session.files.map(f => f.name).join(', ');
    paint();
  }
  function paint() {
    thread.comments = pending ? [...rows, pending.question, pending.reply] : [...rows];
  }
  function add(item) {
    rows.push(row(viText('You'), item.question), row(names[item.provider], item.answer, true));
  }
  if (source.previous) add(source.previous);
  refresh();
  return {
    refresh,
    start(question) {
      pending = {
        question: row(viText('You'), question),
        reply: row(names[session.provider], viText('Replying') + '…')
      };
      thread.canReply = false;
      refresh();
    },
    stream(text) {
      if (closed || !pending || !text) return;
      pending.text = text;
      if (!timer) timer = setTimeout(() => {
        timer = undefined;
        if (closed || !pending) return;
        pending.reply = row(names[session.provider], pending.text, true);
        paint();
      }, 90);
    },
    finish(item, message) {
      clearTimeout(timer);
      timer = undefined;
      if (closed || !pending) return;
      if (item) {
        add(item);
        source.previous = item;
      } else {
        rows.push(pending.question, row('ViChat', message || viText('Cancelled')));
      }
      session.files = [];
      pending = undefined;
      thread.canReply = true;
      refresh();
    },
    dispose() {
      closed = true;
      clearTimeout(timer);
      pending = undefined;
    }
  };
}
module.exports = { placement, originalUnavailable, create, manageFiles, attachFiles };
