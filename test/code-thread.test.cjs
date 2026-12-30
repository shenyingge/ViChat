'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const { create, placement, manageFiles } = require('../src/chat/code-thread');
const { buildPrompt } = require('../inline-prompt');

test('Default placement stays inline without proposals and the panel is always opt-in', () => {
  const config = options => ({ get: (key, fallback) => options[key] ?? fallback });
  for (const granted of [true, false]) {
    assert.equal(placement(config({}), granted), granted ? 'inset' : 'thread');
    assert.equal(placement(config({codeChatLocation:'inline'}), granted), granted ? 'inset' : 'thread');
    assert.equal(placement(config({codeChatLocation:'panel'}), granted), 'panel');
    assert.equal(placement(config({inlineComposer:false}), granted), 'legacy');
    assert.equal(placement(config({codeChatLocation:'panel',inlineComposer:false}), granted), 'legacy');
  }
});

test('Original cards never silently change to a thread, panel or legacy hover', () => {
  for (const inlineComposer of [true, false]) {
    const options = { codeChatLocation:'original', inlineComposer };
    const config = { get:key => options[key] };
    assert.equal(placement(config, true), 'original');
    assert.throws(() => placement(config, false), /Insiders VSIX.*shenyingge.vichat.*enable-proposed-api/);
  }
});

function start(previous) {
  const v = {
    CommentMode: { Preview:1 },
    MarkdownString: class {
      appendText(value) { this.value=value; this.plain=true; }
      appendMarkdown(value) { this.value=value; }
    }
  };
  const session = {thread:{}, provider:'codex', files:[],
    source:{previous,label:'test.js',doc:{languageId:'javascript'},code:'let x = 1;'}};
  const chat = create(v, session, {codex:'Codex',cursor:'Cursor'}, s => {
    s.thread.label='test.js';
    s.thread.contextValue=':access-read:';
  });
  return { chat, session, thread:session.thread };
}

test('A native thread streams safely and reuses only the preceding successful exchange', async () => {
  const earlier={question:'Old question',answer:'Old answer',provider:'cursor'};
  const {chat,session,thread}=start(earlier);
  assert.equal(thread.comments[1].author.name,'Cursor');
  session.files.push({name:'notes.txt',text:'private attachment'});
  chat.start('Next question');
  assert.equal(thread.canReply,false);
  assert.match(thread.contextValue,/:working:/);
  chat.stream('partial');
  chat.stream('newest');
  await wait(135);
  assert.equal(thread.comments.at(-1).body.value,'newest');
  chat.stream('delayed');
  const item={question:'Next question',answer:'**Answer** ![pixel](https://example.invalid/pixel)',provider:'codex'};
  chat.finish(item);
  await wait(115);
  assert.equal(thread.comments.length,4);
  assert.ok(thread.comments[2].body.plain);
  const answer=thread.comments[3].body;
  assert.equal(answer.isTrusted,false);
  assert.equal(answer.supportHtml,false);
  assert.doesNotMatch(answer.value,/!\[/);
  assert.match(answer.value,/\*\*Answer\*\*/);
  assert.ok(thread.canReply);
  assert.match(thread.contextValue,/:answered:/);
  assert.deepEqual(session.files,[]);
  const prompt=buildPrompt(session.source,'Follow up','en');
  assert.match(prompt,/Next question/);
  assert.doesNotMatch(prompt,/Old question|Old answer|private attachment|delayed/);
});

test('Failure, cancellation and disposal reject late writes and leave other threads intact', async () => {
  const previous={question:'First',answer:'Saved',provider:'cursor'};
  const {thread,chat,session}=start(previous);
  const other=start();
  for (const reason of ['Disconnected',undefined]) {
    chat.start('Failed');
    chat.stream('late');
    chat.finish(undefined,reason);
    assert.equal(thread.comments.at(-1).body.value,reason||'Cancelled');
    assert.equal(session.source.previous,previous);
  }
  chat.start('Close');
  chat.stream('late');
  const snapshot=thread.comments;
  chat.dispose();
  chat.finish(previous);
  await wait(130);
  assert.equal(thread.comments,snapshot);
  assert.deepEqual(other.thread.comments,[]);
});

test('File actions are atomic, bounded, removable and ignored after dismissal', async t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vi-files-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=name=>({scheme:'file',fsPath:path.join(dir,name)});
  const txt=file('notes.txt'), image=file('photo.png');
  fs.writeFileSync(txt.fsPath,'snippet');
  fs.copyFileSync(path.join(__dirname,'../media/icon.png'),image.fsPath);
  let paths=[txt,image];
  const v={window:{showOpenDialog:async()=>paths,showQuickPick:async rows=>rows[1]}};
  const {session}=start();
  await assert.rejects(manageFiles(v,session,()=>true),/text and PDF/);
  assert.deepEqual(session.files,[]);
  paths=[txt,txt,{scheme:'https'}];
  await manageFiles(v,session,()=>false);
  assert.deepEqual(session.files,[]);
  await manageFiles(v,session,()=>true);
  assert.equal(session.files.length,1);
  assert.equal(session.files[0].text,'snippet');
  await manageFiles(v,session,()=>true);
  assert.deepEqual(session.files,[]);
});
