'use strict';
const { createInterface } = require('node:readline');
const assert = require('node:assert/strict');
const [provider, scenario, ...args] = process.argv.slice(2);
const codex = provider === 'codex';
const cursor = provider === 'cursor';
assert.ok(codex || cursor || provider === 'antigravity');
const trusted = cursor && scenario === 'trust' && args[0] === '--trust';
assert.deepEqual(
  args,
  codex ? ['app-server', '--listen', 'stdio://'] : trusted ? ['--trust', 'acp'] : ['acp']
);
assert.equal(process.env.HOME, process.env.CODEX_HOME);
assert.equal(process.env.VICHAT_SECRET_CANARY, undefined);
if (scenario==='ignore-eof') {
  process.on('SIGTERM',()=>{});
  setInterval(()=>{},1000);
}
const line = (obj) => JSON.stringify({ jsonrpc: '2.0', ...obj }) + '\r\n';
const emit = (obj) => process.stdout.write(line(obj));
const fs = require('node:fs');
const path = require('node:path');
// Readers and writers share only the synthetic history for this test.
function history(id) {
  assert.match(id, /^thread-[0-9]+$/);
  return path.join(process.env.HOME, id + '.jsonl');
}
const errors = new Map([
  ['expired', [-32000, 'Authentication expired']],
  ['forbidden', [403, 'Access forbidden']],
  ['quota', [402, 'Quota exhausted']],
  ['rate', [429, 'Rate limited']],
  ['unavailable', [503, 'Service unavailable']],
  ['model', [-32602, 'Model unavailable']],
  ['context', [400, 'Context limit reached']]
]);
const queued = [];
let active, late, sessionId, permission;
let prompts = 0,
  cancellations = 0;
function delta(text, target = sessionId) {
  if (codex && target === sessionId) active.text += text;
  if (codex)
    emit({
      method: 'item/agentMessage/delta',
      params: {
        threadId: target,
        turnId: active.turn.id,
        itemId: 'answer',
        delta: text
      }
    });
  else
    emit({
      method: 'session/update',
      params: {
        sessionId: target,
        update: {
          sessionUpdate: 'agent_message_chunk',
          content: { type: 'text', text }
        }
      }
    });
}
function finish(cancelled = false) {
  if (codex) {
    const turn = { ...active.turn, status: cancelled ? 'interrupted' : 'completed' };
    const items = [
      { type: 'userMessage', content: [{ type: 'text', text: active.message }] },
      { type: 'agentMessage', id: 'answer', text: active.text }
    ];
    fs.appendFileSync(history(sessionId), line({ ...turn, items }));
    emit({ method: 'turn/completed', params: { threadId: sessionId, turn: { ...turn, items: [] } } });
  } else emit({ id: active.id, result: { stopReason: cancelled ? 'cancelled' : 'end_turn' } });
  active = undefined;
}
let selectedModel = provider + '-fixture';
function catalog() {
  const select = (id, values) => ({
    id,
    category: id,
    type: 'select',
    currentValue: values[0],
    options: values.map((value) => ({ value, name: value }))
  });
  return {
    sessionId,
    configOptions: [
      select('mode', cursor ? ['ask', 'plan', 'agent'] : ['plan', 'default', 'auto']),
      select('model', scenario === 'switch' ? [selectedModel, selectedModel === 'other' ? provider + '-fixture' : 'other'] : [selectedModel]),
      ...(!cursor ? [select('thought_level', ['low', 'high'])] : [])
    ]
  };
}
createInterface({ input: process.stdin }).on('line', (raw) => {
  const { id, method, params: p, result } = JSON.parse(raw);
  const reply = (result) => emit({ id, result });
  const fail = (code, message) => emit({ id, error: { code, message } });
  if (id === 'permit') {
    permission = result.outcome;
    return;
  }
  if (method === 'initialize') {
    if (scenario === 'init-error') return fail(-32000, 'Authentication expired');
    if (codex) return reply({ userAgent: 'offline-fixture' });
    assert.equal(p.protocolVersion, 1);
    assert.equal(!!p.clientCapabilities._meta?.parameterizedModelPicker, cursor);
    return reply({
      protocolVersion: scenario === 'wrong-version' ? 2 : 1,
      agentCapabilities: { loadSession: scenario !== 'no-load', promptCapabilities: { image: true } }
    });
  }
  if (method === 'initialized') return;
  if (method === 'test/status')
    return reply({
      provider,
      queued: queued.length,
      prompts,
      cancellations,
      active: !!active,
      permission,
      sessionId,
      home: process.env.HOME
    });
  if (method === 'test/queue') return void queued.push({ id, token: p.token });
  if (method === 'test/flush') {
    process.stdout.write('diagnostic\n{invalid\nnull\n');
    emit({ id: -123, result: { token: 'unknown' } });
    const batch = queued.splice(0).reverse();
    for (const [index, job] of batch.entries()) {
      emit({ id: job.id, result: { token: job.token, index } });
      if (index % 7 === 0) emit({ id: job.id, result: { token: 'duplicate' } });
    }
    return reply({ count: batch.length });
  }
  if (method === 'test/truncate')
    return process.stdout.write('{"id":' + id + ',"result":', () => process.exit(18));
  if (method === 'test/crash') return process.exit(17);
  if (method === 'test/delay') {
    late = id;
    return;
  }
  if (method === 'test/late') {
    emit({ id: late, result: { stale: true } });
    return reply({ fresh: true });
  }
  if (method === 'test/fragment') {
    const buf = Buffer.from(line({ id, result: { token: p.token } }));
    const split = buf.indexOf(0xf0) + 2;
    assert.ok(split > 2);
    process.stdout.write(buf.subarray(0, split));
    return setTimeout(() => process.stdout.write(buf.subarray(split)), 15);
  }
  if (method === 'test/release') {
    assert.ok(active);
    reply({ ok: true });
    delta('/end');
    return finish();
  }
  if (method === 'thread/turns/list') {
    const file = history(p.threadId);
    const data = fs.existsSync(file)
      ? fs
          .readFileSync(file, 'utf8')
          .trim()
          .split('\n')
          .map((row) => JSON.parse(row))
          .reverse()
      : [];
    return reply({ data });
  }
  if (method === 'thread/start' || method === 'thread/resume') {
    assert.ok(codex);
    assert.equal(p.approvalPolicy, 'never');
    assert.equal(p.sandbox, 'read-only');
    if (scenario === 'busy' && p.threadId) {
      fs.appendFileSync(history(p.threadId) + '.attempts', 'x');
      return fail(-32603, 'Thread already has an active writer');
    }
    sessionId = p.threadId || 'thread-' + process.pid;
    return reply({
      thread: { id: sessionId, cwd: p.cwd },
      cwd: p.cwd,
      approvalPolicy: 'never',
      sandbox: { type: scenario === 'unsafe' ? 'workspaceWrite' : 'readOnly' }
    });
  }
  if (method === 'session/new' || method === 'session/load') {
    assert.ok(!codex);
    if (scenario === 'trust' && !trusted)
      return fail(-32600, 'Workspace Trust Required: ' + p.cwd + ' is not trusted.');
    if (scenario === 'empty-id') return reply({});
    sessionId = p.sessionId || provider + '-' + process.pid;
    return reply(catalog());
  }
  if (method === 'session/set_config_option') {
    if (scenario === 'switch') {
      assert.ok(!active, 'ACP must not reconfigure an active prompt');
      assert.equal(p.configId, 'model');
      assert.equal(p.value, 'other');
      selectedModel = p.value;
    }
    return reply(catalog());
  }
  if (method === 'turn/interrupt' || method === 'session/cancel') {
    assert.equal(p.threadId || p.sessionId, sessionId);
    if (codex) {
      assert.equal(p.turnId, active.turn.id);
      reply({});
    }
    cancellations++;
    if (scenario === 'ignore-stop') return;
    if (!codex) delta('ignored-after-stop');
    return finish(true);
  }
  if (method !== (codex ? 'turn/start' : 'session/prompt')) return fail(-32601, 'Unknown method');
  assert.equal(p.threadId || p.sessionId, sessionId);
  assert.ok(!active);
  prompts++;
  const blocks = codex ? p.input : p.prompt;
  const message = blocks[0].text.split('\n')[0];
  if (scenario === 'images') {
    assert.equal(message, '');
    assert.equal(blocks.length, 2);
    assert.equal(blocks[1].type, 'image');
    if (codex) assert.match(blocks[1].url, /^data:image\/png;base64,iVBOR/);
    else {
      assert.equal(blocks[1].mimeType, 'image/png');
      assert.match(blocks[1].data, /^iVBOR/);
    }
  }
  if (message === 'pretend-trust') return fail(-32600, 'Workspace Trust Required: example is not trusted.');
  if (errors.has(message)) return fail(...errors.get(message));
  const turn = { id: 'turn-' + process.pid + '-' + prompts, status: 'inProgress' };
  active = { id, turn, message, text: '' };
  if (codex) {
    reply({ turn });
    emit({ method: 'turn/started', params: { threadId: sessionId, turn } });
  }
  delta('unrelated', 'foreign-session');
  if (message === 'permission')
    return emit({
      id: 'permit',
      method: 'session/request_permission',
      params: { sessionId, options: [{ kind: 'allow_once', optionId: 'yes' }] }
    });
  if (scenario === 'switch') {
    const model = codex ? p.model : selectedModel;
    if (message.startsWith('hold/')) return delta(model);
    delta(model);
    return finish();
  }
  if (message.startsWith('hold/')) return delta(message);
  if (message.startsWith('stream/')) {
    const count = Number(message.slice(7));
    assert.ok(count <= 2048);
    for (let n = 0; n < count; n++) delta(n + '/' + '\u{1f331}'.repeat(128) + '\n');
  } else delta(provider + '/' + message);
  finish();
});
