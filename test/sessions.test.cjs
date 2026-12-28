'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { createIndex } = require('../src/sessions/index-store');
const { startupSession, restoreCodex } = require('../src/sessions/startup');

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'index check '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const legacy = [],
    warnings = [];
  const storage = {
    get: (key) => {
      assert.equal(key, 'vichat.acp.v1');
      return legacy;
    }
  };
  const open = () => createIndex(dir, storage, () => warnings.push('warning'));
  const row = (id, provider = 'antigravity') => ({
    id: 'acp:' + id,
    sid: String(id),
    cwd: dir,
    provider,
    name: 'Chat ' + id
  });
  return { dir, folder: path.join(dir, 'acp-index-v2'), legacy, warnings, open, row };
}

test('A v1 index survives upgrade, a newer record wins, and rollback reads the original', (t) => {
  const { legacy, warnings, open, row, folder } = setup(t);
  legacy.push(row(1), row(2, 'cursor'), null, { id: 'acp:broken' });
  const original = structuredClone(legacy);
  const a = open(),
    b = open();
  assert.deepEqual(a.list(), legacy.slice(0, 2));
  assert.deepEqual(a.list(), b.list());
  assert.ok(!fs.existsSync(folder));
  assert.ok(
    a.save({ ...row(1), name: 'Edited', draft: 'not for storage', entries: ['private'], access: 'full' })
  );
  assert.ok(b.save(row(3)));
  const expected = [row(3), { ...row(1), name: 'Edited' }, row(2, 'cursor')];
  for (const store of [a, b, open()]) assert.deepEqual(store.list(), expected);
  assert.deepEqual(legacy, original);
  assert.deepEqual(warnings, []);
});

test(
  'Independent processes save 160 sessions in one directory without losing IDs',
  { timeout: 30000 },
  async (t) => {
    const { dir, open, warnings } = setup(t);
    const current = open();
    const jobs = ['antigravity', 'cursor'].map((provider) => {
      const child = fork(path.join(__dirname, 'fixtures/index-writer.cjs'), [dir, provider, '80']);
      t.after(() => {
        if (child.exitCode === null) child.kill();
      });
      return { child, ready: once(child, 'message'), done: once(child, 'exit') };
    });
    await Promise.all(jobs.map((job) => job.ready));
    assert.deepEqual(current.list(), []);
    for (const { child } of jobs) child.send('start');
    for (const { done } of jobs) assert.equal((await done)[0], 0);
    const rows = current.list();
    assert.equal(rows.length, 160);
    assert.equal(new Set(rows.map((r) => r.id)).size, 160);
    for (const provider of ['antigravity', 'cursor'])
      assert.equal(rows.filter((r) => r.provider === provider).length, 80);
    assert.deepEqual(rows, open().list());
    assert.deepEqual(warnings, []);
  }
);

test('History stays bounded, deduplicated and ordered even with a frozen clock', (t) => {
  const { open, folder, row } = setup(t);
  t.mock.method(Date, 'now', () => 1000);
  const store = open();
  for (let i = 0; i < 260; i++) assert.ok(store.save(row(i)));
  assert.ok(store.save({ ...row(20), model: 'latest' }));
  const rows = store.list();
  assert.equal(rows.length, 250);
  assert.equal(rows[0].model, 'latest');
  assert.equal(rows.at(-1).id, 'acp:10');
  assert.equal(fs.readdirSync(folder).length, 250);
  assert.equal(new Set(rows.map((x) => x.id)).size, 250);
});

test('Partial writes and malformed files never replace readable history', (t) => {
  const { open, row, folder, warnings } = setup(t);
  const store = open();
  store.save(row(1));
  fs.writeFileSync(path.join(folder, 'partial.json.tmp'), '{');
  const bad = path.join(folder, '0000000000000001-' + 'a'.repeat(36) + '.json');
  fs.writeFileSync(bad, '{');
  assert.deepEqual(store.list(), [row(1)]);
  assert.deepEqual(store.list(), [row(1)]);
  assert.equal(warnings.length, 1);
  assert.equal(fs.readFileSync(bad, 'utf8'), '{');
});

test('An interrupted atomic rename leaves the last committed entry intact', (t) => {
  const { open, row, folder, warnings } = setup(t);
  const store = open();
  assert.ok(store.save(row(1)));
  const rename = t.mock.method(fs, 'renameSync', () => {
    throw Error('Disk full');
  });
  assert.equal(store.save({ ...row(1), name: 'uncommitted' }), false);
  rename.mock.restore();
  assert.deepEqual(open().list(), [row(1)]);
  assert.equal(fs.readdirSync(folder).length, 1);
  assert.equal(warnings.length, 1);
});

test('Only trusted matching local workspaces restore ACP in a restricted mode', (t) => {
  const { dir, row } = setup(t);
  const workspace = { isTrusted: true, workspaceFolders: [{ uri: { scheme: 'file', fsPath: dir } }] };
  for (const [provider, elevated, safe] of [
    ['cursor', 'agent', 'ask'],
    ['antigravity', 'auto', 'plan']
  ]) {
    const entry = { ...row('abc', provider), restrictedMode: elevated };
    const restore = (ws, item = entry) => startupSession(entry.id, ws, () => [item]);
    assert.equal(restore(workspace).restrictedMode, safe);
    assert.equal(restore(workspace, { ...entry, restrictedMode: 'plan' }).restrictedMode, 'plan');
    assert.equal(entry.restrictedMode, elevated);
    assert.equal(restore({ ...workspace, isTrusted: false }), undefined);
    assert.equal(restore({ ...workspace, workspaceFolders: [] }), undefined);
    assert.equal(restore(workspace, { ...entry, cwd: os.tmpdir() }), undefined);
    assert.equal(restore(workspace, { ...entry, id: 'acp:other' }), undefined);
    assert.equal(
      restore({ isTrusted: true, workspaceFolders: [{ uri: { scheme: 'ssh', fsPath: dir } }] }),
      undefined
    );
  }
  assert.equal(startupSession(false, workspace, assert.fail), undefined);
});

test('Delayed Codex history cannot overwrite a new draft or a different chat', async () => {
  for (const interrupt of ['read', 'load', 'none']) {
    let untouched = true,
      committed = false,
      discarded = false;
    await restoreCodex('id', {
      client: {
        async read() {
          if (interrupt === 'read') untouched = false;
          return { cwd: process.cwd() };
        }
      },
      untouched: () => untouched,
      make: () => ({
        async load() {
          if (interrupt === 'load') untouched = false;
        }
      }),
      commit: () => {
        committed = true;
      },
      discard: () => {
        if (!committed) discarded = true;
      },
      unavailable: assert.fail
    });
    assert.equal(committed, interrupt === 'none');
    assert.equal(discarded, interrupt === 'load');
  }
});
