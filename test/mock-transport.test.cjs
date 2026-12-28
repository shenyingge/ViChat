'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { lab, providers, load, shorten } = require('./fixtures/mock-harness.cjs');
const batch = load ? 1024 : 128;
const limits = { timeout: 60000 };

for (const crash of [false, true]) {
  const count = crash ? batch / 2 : batch;
  test(
    (crash ? 'Crash and recover with ' : 'Reverse replies with ') +
      count * providers.length +
      ' simultaneous RPCs',
    limits,
    async (t) => {
      const { wire } = lab(t);
      const channels = providers.map(wire);
      await Promise.all(channels.map((channel) => channel.start()));
      const groups = channels.map(({ request }, i) => {
        const tokens = Array.from({ length: count }, (_, n) => providers[i] + '/' + n);
        const results = Promise.allSettled(tokens.map((token) => request('test/queue', { token })));
        return { request, tokens, results };
      });
      // No fixture may reply or exit until all three pipes have the entire batch.
      const snapshots = await Promise.all(groups.map((g) => g.request('test/status', {})));
      assert.deepEqual(
        snapshots.map((s) => s.queued),
        [count, count, count]
      );
      await Promise.all(
        groups.map(async ({ request, tokens, results }, i) => {
          if (crash) await assert.rejects(request('test/crash', {}), /disconnect|unavailable/i);
          else assert.equal((await request('test/flush', {})).count, count);
          const rows = await results;
          assert.equal(rows.length, count);
          for (const [n, row] of rows.entries()) {
            if (crash) {
              assert.equal(row.status, 'rejected');
              assert.match(row.reason.message, /disconnect|unavailable/i);
            } else
              assert.deepEqual(row, {
                status: 'fulfilled',
                value: { token: tokens[n], index: count - 1 - n }
              });
          }
          const channel = channels[i];
          if (channel.client.waiting) assert.equal(channel.client.waiting.size, 0);
          if (crash && i !== 0) {
            assert.equal(channel.client.closed, true);
            await wire(providers[i]).start();
          } else assert.equal((await request('test/status', {})).queued, 0);
        })
      );
    }
  );
}
for (const provider of providers) {
  test(provider + ' reassembles a split UTF-8 code point and CRLF', limits, async (t) => {
    const channel = lab(t).wire(provider);
    await channel.start();
    const token = 'line\n\u{1f331}\u00e9\r\nend';
    assert.deepEqual(await channel.request('test/fragment', { token }), { token });
  });
  test(provider + ' times out a stalled request and isolates late responses', limits, async (t) => {
    const { wire } = lab(t);
    const { start, request, client } = wire(provider);
    await start();
    const restore = shorten(t, 45000);
    try {
      await assert.rejects(request('test/delay', {}), /timed out/);
    } finally {
      restore();
    }
    if (provider === 'codex') assert.deepEqual(await request('test/late', {}), { fresh: true });
    else {
      assert.equal(client.waiting.size, 0);
      await assert.rejects(request('test/status', {}), /disconnected/);
      await wire(provider).start();
    }
  });
  test(provider + ' rejects a failed authentication handshake', limits, async (t) => {
    const channel = lab(t, 'init-error').wire(provider);
    await assert.rejects(channel.start(), provider === 'codex' ? /Authentication expired/ : /sign-in/);
  });
}
