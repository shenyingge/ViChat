'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { LocalReader } = require('./fixtures/transport.cjs').loadTransport('codex');
const { Conversation } = require('../conversation');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vichat-cli-'));
  const file = path.join(dir, 'fake cli');
  fs.copyFileSync(path.join(__dirname, 'fixtures/server.cjs'), file);
  fs.chmodSync(file, 0o700);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return file;
}

test('A failed history process leaves active writers connected', { timeout: 12000 }, async t => {
  const client = new LocalReader(() => {}, fixture(t));
  t.after(() => client.close());
  const id = await client.attach(undefined, process.cwd());
  const writer = await client.call('test/pid', { threadId: id });
  await assert.rejects(client.call('test/disconnect', {}));
  assert.ok(client.attached.has(id));
  assert.deepEqual(await client.call('test/pid', { threadId: id }), writer);
  const shared = await client.call('test/pid', {});
  assert.notEqual(shared.pid, writer.pid);
});

test('Only the failed writer is detached when two conversations run', { timeout: 12000 }, async t => {
  const client = new LocalReader(() => {}, fixture(t));
  t.after(() => client.close());
  const [a,b] = await Promise.all([client.attach(undefined, process.cwd()), client.attach(undefined, process.cwd())]);
  await assert.rejects(client.call('test/disconnect', { threadId: a }));
  assert.ok(!client.attached.has(a));
  assert.ok(client.attached.has(b));
});

test('A streamed response completes and releases its writer', { timeout: 12000 }, async t => {
  const done = Promise.withResolvers();
  const client = new LocalReader((event, data) => chat.notify(event, data), fixture(t));
  const chat = new Conversation(client, { cwd: process.cwd() }, null, (_, reason) => {
    if (reason === 'done') done.resolve();
  });
  t.after(() => client.close());
  await chat.send('sample');
  await done.promise;
  assert.equal(chat.entries[0].text, 'Offline reply');
  assert.equal(chat.pending, undefined);
  assert.equal(client.attached.size, 0);
});

test('An actual CLI exit mid-stream allows reconnect without replay', {timeout:12000}, async t=>{
  const stopped=Promise.withResolvers();
  const client=new LocalReader((event,data)=>chat.notify(event,data),fixture(t));
  const chat=new Conversation(client,{cwd:process.cwd()},null,(_,reason)=>{
    if(reason==='disconnected')stopped.resolve();
  });
  t.after(()=>client.close());
  await chat.send('disconnect-during-stream');
  await stopped.promise;
  assert.equal(chat.partialAnswer,'Offline reply');
  assert.equal(chat.deliveryUnknown,true);
  await chat.reconnect();
  assert.equal(chat.deliveryUnknown,false);
  assert.equal(chat.draft,'disconnect-during-stream');
  assert.equal(chat.pending,undefined);
  assert.equal(chat.entries.length,0);
  assert.equal(client.attached.size,0);
});
