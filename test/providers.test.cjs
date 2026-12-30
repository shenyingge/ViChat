'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Requests, diagnostic } = require('../src/providers/requests');
const { lab, providers } = require('./fixtures/mock-harness.cjs');
const api = require('../src/providers');

test('Shared RPC registry settles once and cleans up after a synchronous write error', async () => {
  const jobs = new Requests();
  await assert.rejects(
    jobs.send(
      'write',
      () => {
        throw Error('write failed');
      },
      () => Error('late')
    ),
    /write failed/
  );
  assert.equal(jobs.size, 0);
  const first = jobs.send('first', (id) => jobs.take(id).resolve(7));
  assert.equal(await first, 7);
  assert.equal(jobs.take(2), undefined);
  const second = jobs.send('second', () => {});
  jobs.failAll(Error('closed'));
  assert.equal(jobs.size, 0);
  await assert.rejects(second, /closed/);
});
test('Diagnostic text hides common credential fields before truncation', () => {
  for (const value of [
    'Authorization: Bearer abc123',
    'access_token=abc123',
    '"apiKey":"abc123"',
    'password: abc123',
    'sk-abc123abc123abc123'
  ]) {
    assert.doesNotMatch(diagnostic(value, 200), /abc123/);
  }
  assert.equal(diagnostic('Status 429', 6), 'Status');
});
test('Ephemeral resources close once on success, failure and cancellation', async () => {
  for (const outcome of ['complete', 'fail', 'cancel', 'prior']) {
    const owner = new AbortController();
    let calls = 0,
      closed = 0;
    if (outcome === 'prior') owner.abort();
    const result = api.withResource(
      owner.signal,
      {
        close() {
          closed++;
        }
      },
      async () => {
        calls++;
        if (outcome === 'fail') throw Error('failed');
        if (outcome === 'cancel') owner.abort();
        return 42;
      }
    );
    if (outcome === 'complete') assert.equal(await result, 42);
    else await assert.rejects(result);
    owner.abort();
    assert.equal(calls, outcome === 'prior' ? 0 : 1);
    assert.equal(closed, 1);
  }
  assert.throws(() => api.provider('unknown'), /Unsupported/);
});
for (const provider of providers)
  test(provider + ' uses the shared inline analysis path with a fresh process', async (t) => {
    const { dir } = lab(t);
    const { analyze } = require('../analysis');
    const result = await analyze(
      { provider, cwd: dir, access: 'read', prompt: 'offline' },
      new AbortController().signal
    );
    assert.equal(result, provider + '/offline');
  });

for (const provider of providers) {
  test(provider + ' streams an inline answer, filters unrelated messages and cancels cleanly', async (t) => {
    const { dir } = lab(t);
    const { analyze } = require('../analysis');
    const ctl = new AbortController();
    const updates = [];
    const timeout = setTimeout(() => ctl.abort(), 5000);
    try {
      await assert.rejects(analyze({
        provider, cwd: dir, access: 'read', prompt: 'hold/partial',
        onText(text) {
          updates.push(text);
          queueMicrotask(() => ctl.abort());
        }
      }, ctl.signal));
      assert.deepEqual(updates, ['hold/partial']);
    } finally {
      clearTimeout(timeout);
    }
  });
}
