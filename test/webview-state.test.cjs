'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const js = fs.readFileSync(path.join(__dirname, '../media/chat-state.js'), 'utf8');

test('Switching between thousands of chats bounds the position cache and keeps recent entries', () => {
  const positions = vm.runInNewContext(js + ';chatPositions(128)');
  for (let n = 0; n < 5000; n++) positions.set(n, { scroll: n });
  positions.set(4872, { scroll: 1 });
  positions.set('fresh', { scroll: 2 });
  assert.equal(positions.get(4872).scroll, 1);
  assert.equal(positions.get(4873), undefined);
  assert.equal(positions.get(4999).scroll, 4999);
  assert.equal(positions.get(0), undefined);
});
test('A burst of 10000 stream frames coalesces and a full snapshot cancels stale work', () => {
  const frames = new Map(),
    seen = [];
  const stream = vm.runInNewContext(js + ';streamFrames(render)', {
    requestAnimationFrame: (fn) => {
      assert.equal(frames.size, 0);
      frames.set(0, fn);
      return 0;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    render: (m) => seen.push(m)
  });
  for (let i = 0; i < 10000; i++) stream.push(i);
  const fn = frames.get(0);
  frames.clear();
  fn();
  assert.deepEqual(seen, [9999]);
  stream.push('stale');
  stream.clear();
  assert.equal(frames.size, 0);
});
