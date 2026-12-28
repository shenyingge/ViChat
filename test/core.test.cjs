'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');

const root = path.resolve(__dirname, '..');
const { pack, add, inputs, unpack } = require(path.join(root, 'attachments'));
const { store, locateAll } = require(path.join(root, 'inline-store'));
const { parse } = require(path.join(root, 'native-keys'));

test('A text attachment preserves the question and the file name', async () => {
  const file = await pack('sample.txt', Buffer.from('test'));
  const prompt = inputs('example', [file])[0].text;
  const message = unpack(prompt);
  assert.equal(message.question, 'example');
  assert.equal(message.files[0].name, 'sample.txt');
});

test('Reject binary data and text larger than 128 KiB', async () => {
  await assert.rejects(pack('file.txt', Buffer.from([65, 0, 66])));
  await assert.rejects(pack('file.txt', Buffer.alloc(131073, 65)));
});

test('Reject excess combined text without changing the attachment list', async () => {
  const first = await pack('a', Buffer.alloc(100000, 65));
  const second = await pack('b', Buffer.alloc(40000, 66));
  const files = [first];
  assert.throws(() => add(files, second));
  assert.deepEqual(files, [first]);
});

test('The packaged icon passes PNG validation', async () => {
  const icon = await fs.readFile(path.join(root, 'media/icon.png'));
  const file = await pack('icon.png', icon);
  assert.match(file.url, /^data:image\/png;base64,/);
});

test('History relocates unique selections, skips ambiguous matches and supports removal', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vichat-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const db = store(dir);
  const uri = 'file:///fixture.js';
  const code = 'const fixture = 1;';
  const entry = await db.save(uri, {
    question: 'question', answer: 'answer', provider: 'codex', start: 0, column: 0, code
  });
  const all = await db.list(uri);
  assert.equal(all.length, 1);
  assert.equal(all[0].code, undefined);
  assert.equal(all[0].answer, 'answer');
  assert.deepEqual(await locateAll(all, '\n' + code), [1]);
  assert.deepEqual(await locateAll(all, '\n' + code + '\n' + code), [null]);
  await db.remove(uri, entry.id);
  assert.deepEqual(await db.list(uri), []);
});

test('A JSONC keybinding can override the editor shortcut', () => {
  const jsonc = '[// example\n{"command":"vichat.bind.ask","key":"a z"},]';
  assert.equal(parse(jsonc).ask, 'Space a z');
});
