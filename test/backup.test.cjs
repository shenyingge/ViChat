'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { exportBackup, importBackup } = require('../src/sessions/backup');
const { store } = require('../inline-store');
const { createIndex } = require('../src/sessions/index-store');
function memory() {
  const map = new Map();
  return {
    get: (key, def) => map.get(key) ?? def,
    keys: () => [...map.keys()],
    update: async (k, v) => map.set(k, v)
  };
}
async function fixture(t) {
  const root = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'vi-backup-'));
  t.after(() => fs.rm(root, { force: true, recursive: true, maxRetries: 5 }));
  const src = path.join(root, 'src'),
    dest = path.join(root, 'new'),
    file = path.join(root, 'saved.vichat-backup');
  const state = memory(),
    next = memory();
  const row = { id: 'acp:cursor:one', provider: 'cursor', sid: 'sample', name: 'first', cwd: root };
  await state.update('vichat.acp.v1', [row]);
  await state.update('vichat.localDirs', [root]);
  await state.update('vichat.mode.v1.' + 'a'.repeat(64), 'agent');
  await state.update('vichat.inline.preferences.v1.cursor', {
    model: 'one',
    modelOptions: { mode: 'agent', fast: 'true' }
  });
  await state.update('vichat.model.v1.thread.' + 'f'.repeat(64), { model: 'two' });
  await state.update('other', 'unrelated-secret');
  const index = createIndex(src, state, assert.fail);
  assert.ok(index.save({ ...row, name: 'newer', turnInfo: [{key:'1'.repeat(64), ms:100, status:'stopped'}] }));
  await store(src).save('file:test', {
    question: 'why',
    answer: 'because',
    provider: 'cursor',
    code: 'original snippet',
    start: 1,
    column: 0
  });
  await exportBackup(src, state, file);
  return { src, dest, file, state, next, row, root };
}
test('Migration preserves history, newer records, preferences and source data without grants', async (t) => {
  const { src, dest, file, state, next, root } = await fixture(t);
  const body = await fs.readFile(file, 'utf8');
  assert.doesNotMatch(body, /unrelated-secret|original snippet|"agent"|vichat\.mode\./);
  await assert.rejects(exportBackup(src, state, file), { code: 'EEXIST' });
  assert.equal(await fs.readFile(file, 'utf8'), body);
  if (process.platform !== 'win32') assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(await importBackup(dest, next, file), { added: 5, skipped: 0 });
  assert.deepEqual(next.get('vichat.localDirs'), [root]);
  assert.deepEqual(await store(dest).list('file:test'), await store(src).list('file:test'));
  assert.equal(createIndex(dest, next, assert.fail).list()[0].name, 'newer');
  assert.deepEqual(createIndex(dest, next, assert.fail).list()[0].turnInfo,
    [{key:'1'.repeat(64), ms:100, status:'stopped'}]);
  await next.update('vichat.localDirs', []);
  assert.deepEqual(await importBackup(dest, next, file), { added: 0, skipped: 5 });
  assert.deepEqual(next.get('vichat.localDirs'), []);
  assert.equal(state.get('vichat.acp.v1')[0].name, 'first');
});
test('Restore is repeatable after an interrupted preference write', async (t) => {
  const { dest, file, next } = await fixture(t);
  const update = next.update;
  next.update = (k, v) => {
    if (k === 'vichat.localDirs') throw Error('Interrupted');
    return update(k, v);
  };
  await assert.rejects(importBackup(dest, next, file), /Interrupted/);
  next.update = update;
  await importBackup(dest, next, file);
  assert.equal(next.get('vichat.acp.v1').length, 1);
  assert.equal((await store(dest).list('file:test')).length, 1);
});
test('Restore validates the complete file before writing any records', async (t) => {
  const { file, dest, next } = await fixture(t);
  const raw = await fs.readFile(file, 'utf8');
  for (const mutate of [
    (b) => (b.format = 'unknown'),
    (b) => (b.payload.answers[0].folder = '..'),
    (b) => (b.payload.answers[0].id = '../file'),
    (b) => b.payload.settings.push(['vichat.mode.v1.x', 'auto']),
    (b) => (b.payload.sessions[0].cwd = 'relative'),
    (b) => (b.payload.answers[0].data.answer = null),
    (b) => b.payload.sessions.push(b.payload.sessions[0])
  ]) {
    const b = JSON.parse(raw);
    mutate(b);
    b.checksum = createHash('sha256').update(JSON.stringify(b.payload)).digest('hex');
    await fs.writeFile(file, JSON.stringify(b));
    await assert.rejects(importBackup(dest, next, file));
  }
  for (const value of [raw.slice(0, -1), raw.replace('because', 'altered')]) {
    await fs.writeFile(file, value);
    await assert.rejects(importBackup(dest, next, file));
  }
  assert.deepEqual(next.keys(), []);
  await assert.rejects(fs.stat(dest), { code: 'ENOENT' });
});
test('Restore cannot follow a linked answer directory', async (t) => {
  const { file, src, dest, next } = await fixture(t);
  await fs.mkdir(dest);
  await fs.symlink(src, path.join(dest, 'inline-answers'), 'junction');
  await assert.rejects(importBackup(dest, next, file));
  assert.deepEqual(next.keys(), []);
});
test('A cancelled or untrusted command never uses a supplied backup path', async () => {
  const commands = {},
    ctx = { subscriptions: [] };
  const v = {
    workspace: { isTrusted: false },
    commands: { registerCommand: (k, fn) => (commands[k] = fn) },
    window: {}
  };
  require('../src/sessions/backup-commands').register(v, ctx, () => false);
  assert.equal(ctx.subscriptions.length, 2);
  for (const command of Object.values(commands)) await command('ignored');
  v.workspace.isTrusted = true;
  v.window.showOpenDialog = async () => [{ scheme: 'file' }];
  v.window.showSaveDialog = async () => ({ scheme: 'file' });
  v.window.showWarningMessage = async () => undefined;
  for (const command of Object.values(commands)) await command('ignored');
});

test('An import exceeding the visible index limit stops before writing preferences or answers', async t => {
  const { dest, next, file, row } = await fixture(t);
  const full = Array.from({ length: 250 }, (_, i) => ({ ...row, id: 'acp:cursor:' + i }));
  await next.update('vichat.acp.v1', full);
  await assert.rejects(importBackup(dest, next, file), /Invalid or incomplete/);
  assert.deepEqual(next.keys(), ['vichat.acp.v1']);
  assert.deepEqual(next.get('vichat.acp.v1'), full);
  assert.deepEqual(await store(dest).list('file:test'), []);
});

test('Backup dialogs enforce trust, local storage and idle sessions, then permit retry', async t => {
  const { root, src, dest, state, next } = await fixture(t);
  const file = { scheme: 'file', fsPath: path.join(root, 'new.vichat-backup') };
  let busy = true;
  const ctx = { subscriptions: [], globalState: state, globalStorageUri: { scheme: 'file', fsPath: src } };
  const commands = {};
  const events = [];
  const v = {
    workspace: { isTrusted: true },
    commands: { registerCommand: (k, fn) => (commands[k] = fn) },
    window: {
      showOpenDialog: async () => [file], showSaveDialog: async () => file,
      showWarningMessage: async (_, options, action) => {
        if (options?.modal) return action;
        events.push('wait');
      },
      showInformationMessage: () => events.push('done'),
      showErrorMessage: () => events.push('error')
    }
  };
  require('../src/sessions/backup-commands').register(v, ctx, () => busy);
  const save = commands['vichat.exportBackup'];
  await save();
  busy = false;
  file.scheme = 'remote';
  await save();
  await assert.rejects(fs.stat(file.fsPath), { code: 'ENOENT' });
  file.scheme = 'file';
  await save();
  await save();
  ctx.globalState = next;
  ctx.globalStorageUri.fsPath = dest;
  await commands['vichat.importBackup']();
  assert.deepEqual(events, ['wait', 'wait', 'done', 'error', 'done']);
  assert.deepEqual(await store(dest).list('file:test'), await store(src).list('file:test'));
});
