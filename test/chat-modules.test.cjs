'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHistory } = require('../src/chat/history');
const { viewState } = require('../src/chat/view-state');
const { remotePermissions } = require('../src/chat/permissions');
const { changeOptions } = require('../src/chat/remote-options');
const { projectIndex } = require('../projects');

function drawer(list) {
  const cwd = process.cwd();
  const state = { current: { cwd }, visits: [] };
  const posts = [];
  const rows = [
    { id: 'acp:1', provider: 'cursor', cwd, name: 'Cursor · First', updatedAt: 3 },
    { id: 'acp:2', provider: 'antigravity', cwd, name: 'Antigravity · Second', updatedAt: 1 }
  ];
  const h = createHistory({
    state,
    client: { list },
    directory: { refresh: async () => {}, index: () => projectIndex([], [cwd], [], cwd, cwd) },
    remoteIndex: () => rows,
    settings: () => ({ get: (_, fallback) => fallback }),
    projectDir: () => cwd,
    sessions: new Map(),
    title: (t) => t.name,
    post: (m) => posts.push(m)
  });
  return { h, posts, state, cwd };
}

test('History merges local and ACP metadata, filters results and keeps resume targets', async () => {
  const { h, posts, cwd } = drawer(async (_, query) => ({
    data: query ? [] : [{ id: 'local', name: 'Native', cwd: process.cwd(), updatedAt: 2 }]
  }));
  await h.history({});
  assert.deepEqual(
    posts[0].rows.map((r) => r.name),
    ['First', 'Native', 'Second']
  );
  assert.equal(h.project('folder:' + cwd).root, cwd);
  await h.history({ query: 'seCond' });
  assert.deepEqual(
    posts[1].rows.map((r) => r.id),
    ['acp:2']
  );
  assert.equal(h.choices.size, 1);
  assert.equal(h.choices.get('acp:2').t.remote, true);
});

test('Unavailable Codex leaves ACP project history accessible', async () => {
  const { h, posts, cwd } = drawer(async () => {
    throw Error('Offline');
  });
  await h.history({});
  assert.ok(posts[0].warning);
  await h.projectRows({ id: 'folder:' + cwd, request: 2 });
  assert.deepEqual(
    posts[1].rows.map((r) => r.agent),
    ['Cursor', 'Antigravity']
  );
  assert.deepEqual(posts[1].cursors, [null]);
});

test('Late responses cannot replace a newer history search or another chat', async () => {
  const late = Promise.withResolvers();
  const { h, posts } = drawer(async (_, query) => (query === 'old' ? late.promise : { data: [] }));
  const old = h.history({ query: 'old' });
  await h.history({ query: 'new' });
  late.resolve({ data: [] });
  await old;
  assert.deepEqual(
    posts.map((p) => p.query),
    ['new']
  );
  const next = drawer(async () => ({ data: [] }));
  const pending = next.h.history({ recent: true });
  next.state.current = {};
  await pending;
  assert.equal(next.posts.length, 0);
});

test('A stream update omits prior answers and file contents, full state isolates requests', () => {
  const file = { id: 'f', name: 'input', text: 'sensitive', url: 'private bytes' };
  const s = {
    key: 'a',
    files: [file],
    entries: [{ text: 'previous answer' }],
    revision: 2,
    followups: { items: [] },
    pending: { text: 'partial', question: 'question', options: { files: [file] } }
  };
  const options = {
    requests: new Map([
      [1, { id: 1, s }],
      [2, { id: 2, s: {} }]
    ]),
    confirmFullAccess: () => true,
    queueMode: () => 'steer',
    enterMode: () => 'enter'
  };
  const diff = viewState(s, 'stream', true, options);
  assert.equal(diff.type, 'stream');
  assert.equal(diff.row.text, 'partial');
  assert.doesNotMatch(JSON.stringify(diff), /previous answer|sensitive|private bytes/);
  const full = viewState(s, 'switch', true, options);
  assert.equal(full.rows.length, 2);
  assert.deepEqual(
    full.requests.map((r) => r.id),
    [1]
  );
  assert.doesNotMatch(JSON.stringify(full), /sensitive|private bytes/);
});

test('An approval cannot cross a session or panel change while the dialog is open', async () => {
  for (const change of ['current', 'panel', 'serial', 'closed', 'none']) {
    const s = { remote: 'cursor', cwd: process.cwd() };
    const state = { panel: { visible: true }, current: s, serial: 1, closed: false };
    const v = {
      workspace: { isTrusted: true },
      window: {
        showWarningMessage: async (_, __, action) => {
          if (change === 'panel') state.panel = { visible: true };
          if (change === 'current') state.current = {};
          if (change === 'serial') state.serial++;
          if (change === 'closed') state.closed = true;
          return action;
        }
      }
    };
    const approval = remotePermissions(v, {}, state);
    const result = await approval.approveRemote(s, {
      toolCall: { title: 'Write' },
      options: [{ kind: 'allow_once' }]
    });
    assert.equal(result, change === 'none' ? 'allow_once' : false);
  }
});

test('Cursor trust rejects mismatched paths before showing a dialog', async () => {
  const session = { remote: 'cursor', cwd: process.cwd() };
  const state = { current: session, panel: { visible: true }, serial: 1 };
  const v = { workspace: { isTrusted: true }, window: { showWarningMessage: assert.fail } };
  await assert.rejects(
    remotePermissions(v, {}, state).confirmCursorTrust(session, 'unrelated'),
    /different directory/
  );
});

test('A delayed elevated mode decision cannot change another session', async () => {
  const option = { id: 'mode', category: 'mode', options: [{ name: 'Agent', value: 'agent' }] };
  const s = {
    connected: true,
    link: {},
    choice: () => option,
    configure: assert.fail,
    isRestricted: () => false
  };
  const state = { current: s, panel: { visible: true }, serial: 1 };
  const window = {
    showWarningMessage: async (_, __, action) => {
      state.current = {};
      return action;
    }
  };
  await changeOptions(
    s,
    { type: 'cliOption', configId: 'mode', value: 'agent' },
    { state, window, draw: () => {} }
  );
  assert.equal(s.picking, false);
});
