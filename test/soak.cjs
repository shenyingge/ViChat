'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { setTimeout: sleep } = require('node:timers/promises');
const { lab, providers, until } = require('./fixtures/mock-harness.cjs');
const seconds = Number(process.argv[2]);
const width = 64;
test('Sustained offline RPC traffic and process recycling', { timeout: (seconds + 50) * 1000 }, async (t) => {
  const { wire, dispose, childCount } = lab(t);
  const channels = providers.map(wire);
  await Promise.all(channels.map((c) => c.start()));
  const start = performance.now(),
    cpu = process.cpuUsage();
  const samples = [];
  let rounds = 0,
    restarts = 0;
  function sample() {
    global.gc();
    const { heapUsed, rss } = process.memoryUsage();
    const used = process.cpuUsage(cpu);
    const elapsedMs = Math.round(performance.now() - start);
    const item = {
      elapsedMs,
      rounds,
      heapUsed,
      rss,
      cpuMs: Math.round((used.user + used.system) / 1000),
      children: childCount()
    };
    samples.push(item);
    return item;
  }
  const initial = sample();
  while (performance.now() - start < seconds * 1000) {
    await Promise.all(
      channels.map(async ({ request, client }, index) => {
        const prefix = providers[index] + '/' + rounds + '/';
        const jobs = Array.from({ length: width }, (_, n) => request('test/queue', { token: prefix + n }));
        const [results, ack] = await Promise.all([Promise.all(jobs), request('test/flush', {})]);
        assert.equal(ack.count, width);
        results.forEach((r, n) => assert.deepEqual(r, { token: prefix + n, index: width - 1 - n }));
        if (client.waiting) assert.equal(client.waiting.size, 0);
      })
    );
    rounds++;
    if (rounds === 1 || rounds % 50 === 0) {
      const i = restarts++ % providers.length;
      await assert.rejects(channels[i].request('test/crash', {}), /disconnect|unavailable/i);
      dispose(channels[i].client);
      channels[i] = wire(providers[i]);
      await channels[i].start();
      await until(() => childCount() === 3);
    }
    if (rounds % 100 === 0) {
      const current = sample();
      assert.equal(current.children, 3);
      assert.ok(
        current.heapUsed - initial.heapUsed < 32 * 1024 * 1024,
        'Retained heap exceeds the regression budget'
      );
    }
    await sleep(200);
  }
  for (const c of channels) dispose(c.client);
  await until(() => childCount() === 0);
  const final = sample();
  const summary = {
    seconds,
    rounds,
    restarts,
    verifiedResponses: rounds * providers.length * width,
    elapsedMs: final.elapsedMs,
    remainingChildren: final.children,
    heapGrowth: final.heapUsed - initial.heapUsed,
    peakSampledRSS: Math.max(...samples.map((s) => s.rss)),
    cpuMs: final.cpuMs
  };
  fs.writeFileSync('reports/soak.json', JSON.stringify({ summary, samples }, null, 2));
  console.log(summary);
  assert.ok(summary.heapGrowth < 32 * 1024 * 1024);
  assert.ok(summary.elapsedMs >= seconds * 1000);
  assert.equal(summary.remainingChildren, 0);
});
