'use strict';
const { mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const child = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const { offlineEnv } = require('./offline-env.cjs');
const cli = require('../../cli-paths');
const providers = ['codex', 'cursor', 'antigravity'];
const load = process.env.VICHAT_MOCK_LOAD === '1';
const launch = child.spawn;
const fixtures = new Map();

// Capture the launch boundary before importing the actual transports. Unregistered
// executables always fail, even when a developer has a real CLI on PATH.
const hook = mock.method(child, 'spawn', (file, args, options) => {
  const state = fixtures.get(file);
  assert.ok(state, 'Unexpected executable');
  assert.ok(!options.shell);
  const proc = launch(
    process.execPath,
    [path.join(__dirname, 'fault-cli.cjs'), state.provider, state.scenario, ...args],
    { cwd: state.dir, env: offlineEnv(state.dir), stdio: options.stdio, shell: false }
  );
  state.children.add(proc);
  proc.once('close', () => state.children.delete(proc));
  return proc;
});
const { LocalReader } = require('../../codex');
const { Link } = require('../../acp');
hook.mock.restore();
const { Conversation } = require('../../conversation');
const { RemoteChat } = require('../../remote');
const { Followups } = require('../../followups');

async function until(predicate, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (!predicate()) {
    if (Date.now() > deadline) throw Error('Fixture did not reach expected state');
    await sleep(10);
  }
}

function lab(t, scenario = 'normal') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vichat-offline-'));
  const file = (provider) => path.join(dir, 'mock-' + provider);
  const children = new Set();
  const clients = new Set();
  for (const provider of providers) fixtures.set(file(provider), { dir, children, provider, scenario });
  t.mock.method(cli, 'executable', file);
  t.mock.method(cli, 'environment', () => ({ VICHAT_SECRET_CANARY: 'synthetic' }));
  t.after(async () => {
    for (const client of clients) client.close();
    for (const provider of providers) fixtures.delete(file(provider));
    try {
      await until(() => !children.size, 5000);
    } finally {
      for (const proc of children) proc.kill('SIGKILL');
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    }
  });
  function wire(provider) {
    const codex = provider === 'codex';
    const client = codex
      ? new LocalReader(() => {}, file(provider))
      : new Link(provider, dir, async () => false);
    clients.add(client);
    const request = codex ? client.call.bind(client) : client.request.bind(client);
    return {
      client,
      request,
      async start() {
        if (!codex)
          await request('initialize', {
            protocolVersion: 1,
            clientCapabilities: provider === 'cursor' ? { _meta: { parameterizedModelPicker: true } } : {}
          });
        const status = await request('test/status', {});
        assert.equal(status.provider, provider);
        assert.equal(status.home, dir);
      }
    };
  }
  async function conversation(provider, approve = async () => false, confirmTrust) {
    const codex = provider === 'codex';
    const events = [];
    const draw = (_, event) => {
      if (event) events.push(event);
    };
    let chat;
    if (codex) {
      const client = new LocalReader((method, data) => chat.notify(method, data), file(provider));
      clients.add(client);
      chat = new Conversation(client, { cwd: dir }, null, draw);
    } else {
      chat = new RemoteChat({ provider, cwd: dir }, draw, () => {}, approve, confirmTrust);
      clients.add(chat);
    }
    chat.followups = new Followups(
      chat,
      () => {},
      () => {}
    );
    if (!codex) await chat.connectWithTrust();
    const request = (method) =>
      codex ? chat.client.call(method, { threadId: chat.id }) : chat.link.request(method, {});
    return {
      chat,
      events,
      request,
      async send(text) {
        await chat.send(text);
        await until(() => !chat.pending);
      }
    };
  }
  function dispose(client) {
    client.close();
    clients.delete(client);
    hook.mock.resetCalls();
    cli.executable.mock.resetCalls();
    cli.environment.mock.resetCalls();
  }
  return { dir, wire, conversation, dispose, childCount: () => children.size };
}

// Shorten only the deadline under test. All other timers, including the test
// runner watchdog and transport cleanup, retain their normal durations.
function shorten(t, deadline) {
  const original = global.setTimeout;
  const timer = t.mock.method(global, 'setTimeout', (fn, ms, ...args) =>
    original(fn, ms === deadline ? 100 : ms, ...args)
  );
  return () => timer.mock.restore();
}
module.exports = { lab, providers, load, until, shorten };
