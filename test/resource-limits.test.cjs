'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { lab, until } = require('./fixtures/mock-harness.cjs');
const { pack, add, inputs, maxFile } = require('../attachments');
const { Conversation } = require('../conversation');

test(
  'A released writer that ignores EOF and termination is reaped without losing another writer',
  { timeout: 15000 },
  async (t) => {
    const { wire, dir, childCount } = lab(t, 'ignore-eof');
    const { client } = wire('codex');
    const one = await client.attach(undefined, dir),
      two = await client.attach(undefined, dir);
    const real = setTimeout;
    t.mock.method(global, 'setTimeout', (fn, ms, ...args) =>
      real(fn, [10000, 2000].includes(ms) ? 100 : ms, ...args)
    );
    client.release(one);
    await until(() => childCount() === 1);
    assert.equal((await client.call('test/status', { threadId: two })).sessionId, two);
    client.close();
    await until(() => childCount() === 0);
  }
);

test('A 5000-turn history refresh keeps chronological order, stable identities and richer answers', async () => {
  const chat = new Conversation({}, {}, null, () => {});
  const data = Array.from({ length: 5000 }, (_, i) => ({
    id: String(4999 - i),
    status: 'completed',
    items: [
      { type: 'userMessage', content: [{ type: 'text', text: 'question ' + i }] },
      { type: 'agentMessage', text: 'reply ' + i }
    ]
  }));
  await chat.syncHistory({ data }, 0);
  assert.equal(chat.entries.length, 5000);
  assert.equal(chat.entries[0].id, '0');
  assert.equal(chat.entries.at(-1).id, '4999');
  const recent = chat.entries.at(-1);
  recent.text += ' richer';
  assert.equal(await chat.syncHistory({ data: data.slice(0, 6), nextCursor: 'older' }, 0), false);
  assert.equal(chat.entries.at(-1), recent);
  assert.equal(new Set(chat.entries.map((row) => row.id)).size, 5000);
});

test('Attachment budgets reject oversized or duplicate input without damaging retained files', async () => {
  const list = [];
  for (let n = 0; n < 8; n++) add(list, await pack(n + '.txt', Buffer.alloc(16384, 65)));
  add(list, list[0]);
  assert.equal(list.length, 8);
  assert.throws(() => add(list, { name: 'more', text: 'extra', size: 5 }), /8 files/);
  assert.equal(inputs('prompt', list).length, 1);
  await assert.rejects(pack('too-large', Buffer.alloc(maxFile + 1)), /10 MiB/);
  const images = [{ name: 'a', size: maxFile, url: 'sample' }];
  assert.throws(() => add(images, { name: 'b', size: maxFile, url: 'other' }), /16 MiB/);
  assert.equal(images.length, 1);
  const text = [await pack('limit.txt', Buffer.alloc(131072, 65))];
  assert.throws(() => add(text, { name: 'b', size: 1, text: 'b' }), /128 KiB/);
  assert.equal(text.length, 1);
});
