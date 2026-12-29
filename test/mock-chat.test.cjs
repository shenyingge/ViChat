'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { lab, providers, load, until, shorten } = require('./fixtures/mock-harness.cjs');
const limits = { timeout: 60000 };
const perProvider = load ? 12 : 4;
const chunks = load ? 2048 : 256;
const errors = {
  expired: /Authentication expired|requires sign-in/,
  forbidden: /Access forbidden/,
  rate: /Rate limited/,
  quota: /Quota exhausted/,
  unavailable: /Service unavailable/,
  model: /Model unavailable/,
  context: /Context limit reached/
};

// Collect a rejection immediately, even when other windows are still opening.
async function startHeld(room, question) {
  const { chat, request } = room;
  const result = Promise.allSettled([chat.send(question)]).then((rows) => rows[0]);
  if (chat.client) assert.equal((await result).status, 'fulfilled');
  const status = await request('test/status');
  assert.equal(status.active, true);
  assert.equal(status.prompts, 1);
  assert.equal(status.sessionId, chat.sid || chat.id);
  return { ...room, result };
}

test(
  perProvider * providers.length + ' concurrent chats isolate cancellation, crashes and successful replies',
  limits,
  async (t) => {
    const { conversation } = lab(t);
    const rooms = await Promise.all(
      providers.flatMap((provider) =>
        Array.from({ length: perProvider }, async (_, i) => {
          const marker = 'hold/' + provider + '/' + i;
          const room = await startHeld(await conversation(provider), marker);
          const { chat } = room;
          await assert.rejects(chat.send('duplicate'), /busy|progress/);
          chat.followups.add('next/' + marker, false, true);
          return { ...room, marker, i };
        })
      )
    );
    // Wait until every stream is open before triggering any completion.
    assert.equal(new Set(rooms.map(({ chat }) => chat.sid || chat.id)).size, rooms.length);
    for (const { chat } of rooms) assert.ok(chat.pending);
    await Promise.all(
      rooms.map(async ({ chat, marker, i, request, result, events }) => {
        const crash = i % 4 === 0,
          cancel = i % 4 === 1;
        if (crash) await assert.rejects(request('test/crash'), /disconnect|unavailable/i);
        else if (cancel) await Promise.all([chat.stop(), chat.stop()]);
        else await request('test/release');
        const outcome = await result;
        await until(() => !chat.pending);
        assert.equal(outcome.status, crash && !chat.client ? 'rejected' : 'fulfilled');
        assert.equal(chat.followups.items.length, 1);
        assert.equal(chat.followups.items[0].text, 'next/' + marker);
        assert.equal(chat.followups.items[0].paused, true);
        if (crash) {
          assert.equal(chat.draft, marker);
          if (chat.client) {
            assert.equal(chat.deliveryUnknown, true);
            assert.equal(chat.partialAnswer, marker);
            await assert.rejects(chat.send('retry'), /Reconnect/);
          } else {
            assert.equal(chat.entries.at(-1).text, marker);
            assert.equal(chat.connected, false);
          }
          assert.ok(!events.includes('done'));
        } else {
          assert.equal(chat.entries.length, 1);
          const row = chat.entries[0];
          assert.equal(row.question, marker);
          assert.equal(row.text, cancel ? marker : marker + '/end');
          assert.equal(row.notice, cancel ? 'Generation stopped' : '');
          assert.equal(events.filter((e) => e === 'done').length, 1);
          if (!chat.client) {
            const status = await request('test/status');
            assert.equal(status.cancellations, cancel ? 1 : 0);
            assert.equal(status.prompts, 1);
          }
        }
        if (chat.client) assert.equal(chat.client.attached.size, 0);
        else assert.equal(chat.link.waiting.size, 0);
      })
    );
  }
);

for (const provider of providers) {
  const codex = provider === 'codex';
  for (const [reason, pattern] of Object.entries(errors)) {
    test(
      provider + ' preserves draft, files and queue on ' + reason + ' and recovers without replay',
      limits,
      async (t) => {
        const { chat, send, events, request } = await lab(t).conversation(provider);
        const file = { id: 'sample', name: 'note.txt', kind: 'text', text: 'synthetic' };
        chat.files.push(file);
        chat.followups.items.push({ id: 'queued', text: 'later' });
        await assert.rejects(send(reason), pattern);
        assert.equal(chat.pending, undefined);
        assert.equal(chat.draft, reason);
        assert.deepEqual(chat.files, [file]);
        assert.equal(chat.entries.length, 0);
        assert.equal(events.filter((e) => e === 'failed').length, 1);
        assert.equal(chat.followups.items[0].paused, true);
        const session = chat.sid || chat.id;
        if (codex) {
          assert.equal(chat.client.attached.size, 0);
          assert.ok(!chat.deliveryUnknown);
          await chat.reconnect();
        } else {
          assert.equal(chat.connected, false);
          await chat.connectWithTrust();
          assert.equal((await request('test/status')).prompts, 0);
        }
        assert.equal(chat.sid || chat.id, session);
        assert.equal(chat.draft, reason);
        assert.equal(events.filter((e) => e === 'start').length, 1);
        chat.draft = 'manual';
        await send('manual');
        assert.equal(chat.entries.length, 1);
        assert.equal(chat.entries[0].text, provider + '/manual');
        assert.equal(chat.entries[0].files.length, 1);
        assert.equal(chat.followups.items[0].text, 'later');
      }
    );
  }
  test(
    provider + ' delivers ' + chunks + ' Unicode chunks intact followed by ordered queued turns',
    limits,
    async (t) => {
      const { chat, send, request, events } = await lab(t).conversation(provider);
      await send('stream/' + chunks);
      const expected = Array.from(
        { length: chunks },
        (_, i) => i + '/' + '\u{1f331}'.repeat(128) + '\n'
      ).join('');
      assert.equal(chat.entries[0].text.length, expected.length);
      assert.ok(chat.entries[0].text === expected);
      const session = chat.sid || chat.id;
      const held = chat.send('hold/second');
      if (codex) await held;
      assert.equal((await request('test/status')).active, true);
      chat.followups.add('third', false);
      chat.followups.add('fourth', false);
      await request('test/release');
      await held;
      await until(() => !chat.pending && !chat.followups.items.length);
      assert.equal(chat.sid || chat.id, session);
      assert.deepEqual(
        chat.entries.slice(1).map((e) => e.text),
        ['hold/second/end', provider + '/third', provider + '/fourth']
      );
      assert.equal(events.filter((e) => e === 'done').length, 4);
    }
  );

  test(provider + ' preserves newer input when a partial reply is cut off mid-frame', limits, async (t) => {
    const room = await lab(t).conversation(provider);
    const { chat, request, result, events } = await startHeld(room, 'hold/original');
    chat.draft = 'newer text';
    chat.followups.add('later', false);
    await assert.rejects(request('test/truncate'), /disconnect|unavailable/i);
    await result;
    await until(() => !chat.pending);
    assert.equal(chat.draft, 'newer text');
    assert.deepEqual(
      chat.followups.items.map((item) => [item.text, item.paused]),
      [
        ['hold/original', true],
        ['later', true]
      ]
    );
    if (codex) {
      assert.equal(chat.partialAnswer, 'hold/original');
      await chat.reconnect();
      assert.equal(chat.deliveryUnknown, false);
    } else {
      assert.equal(chat.entries[0].text, 'hold/original');
      await chat.connectWithTrust();
      assert.equal((await request('test/status')).prompts, 0);
    }
    assert.equal(events.filter((e) => e === 'start').length, 1);
    assert.equal(chat.draft, 'newer text');
    await room.send('newer text');
    assert.equal(chat.entries.at(-1).text, provider + '/newer text');
    assert.equal(chat.followups.items.length, 2);
  });

  if (codex) {
    test('Codex refuses a writer that does not confirm read-only access', limits, async (t) => {
      const { chat } = await lab(t, 'unsafe').conversation(provider);
      await assert.rejects(chat.send('private draft'), /read-only/);
      assert.equal(chat.draft, 'private draft');
      assert.equal(chat.client.attached.size, 0);
      assert.equal(chat.entries.length, 0);
    });
    continue;
  }
  for (const [scenario, error] of [
    ['wrong-version', /ACP v1/],
    ['empty-id', /valid session/]
  ]) {
    test(provider + ' rejects ' + scenario + ' before sending', limits, async (t) => {
      await assert.rejects(lab(t, scenario).conversation(provider), error);
    });
  }
  test(provider + ' refuses to substitute a new session when resume is unsupported', limits, async (t) => {
    const { chat, send } = await lab(t, 'no-load').conversation(provider);
    await send('first');
    const id = chat.sid;
    chat.close();
    await assert.rejects(chat.connectWithTrust(), /cannot resume/);
    assert.equal(chat.sid, id);
    assert.equal(chat.connected, false);
    assert.equal(chat.entries.length, 1);
  });
  test(provider + ' preserves the restricted mode if a change is not confirmed', limits, async (t) => {
    const { chat } = await lab(t).conversation(provider);
    const mode = provider === 'cursor' ? 'ask' : 'plan';
    const desired = provider === 'cursor' ? 'agent' : 'auto';
    assert.equal(chat.restrictedMode, mode);
    await assert.rejects(chat.configure(chat.choice('mode', desired), desired), /confirm the mode/);
    assert.equal(chat.restrictedMode, mode);
    assert.equal(chat.model, provider + '-fixture');
  });
  test(provider + ' discards approval returned after the turn was cancelled', limits, async (t) => {
    const approval = Promise.withResolvers();
    const room = await lab(t).conversation(provider, () => approval.promise);
    const { chat, result, request } = await startHeld(room, 'permission');
    assert.equal(chat.pending.progress.approvals, 1);
    await chat.stop();
    assert.equal((await result).status, 'fulfilled');
    approval.resolve(true);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual((await request('test/status')).permission, { outcome: 'cancelled' });
    await room.send('fresh');
    assert.equal(chat.entries[1].text, provider + '/fresh');
  });
  test(provider + ' closes an unresponsive prompt when cancellation is ignored', limits, async (t) => {
    const room = await lab(t, 'ignore-stop').conversation(provider);
    const { chat, result } = await startHeld(room, 'hold/unresponsive');
    const restore = shorten(t, 4000);
    try {
      await chat.stop();
    } finally {
      restore();
    }
    assert.equal((await result).status, 'fulfilled');
    assert.equal(chat.link.closed, true);
    assert.equal(chat.link.waiting.size, 0);
    assert.equal(chat.entries[0].notice, 'Generation stopped');
    assert.equal(chat.entries[0].text, 'hold/unresponsive');
    await chat.connectWithTrust();
    await room.send('fresh');
    assert.equal(chat.entries[1].text, provider + '/fresh');
  });
}

test('Codex limits writer contention retries and never dispatches a turn', limits, async (t) => {
  const { chat, send, events } = await lab(t, 'busy').conversation('codex');
  await send('one');
  const thread = chat.id;
  await send('two');
  assert.equal(chat.writerBusy, true);
  assert.equal(chat.draft, 'two');
  assert.equal(chat.client.attached.size, 0);
  assert.deepEqual(
    chat.entries.map((row) => row.text),
    ['codex/one']
  );
  assert.equal(events.filter((e) => e === 'attached').length, 1);
  const attempts = require('node:path').join(chat.cwd, thread + '.jsonl.attempts');
  assert.equal(require('node:fs').readFileSync(attempts, 'utf8'), 'xxx');
});

test(
  'Cursor retries setup only after explicit workspace trust, never on a prompt error',
  limits,
  async (t) => {
    const { conversation, dir } = lab(t, 'trust');
    const confirmations = [];
    const { chat, send, request } = await conversation('cursor', undefined, async (_, cwd) => {
      confirmations.push(cwd);
      return cwd;
    });
    assert.deepEqual(confirmations, [dir]);
    assert.equal((await request('test/status')).prompts, 0);
    await assert.rejects(send('pretend-trust'), (error) => {
      assert.equal(error.untrustedPath, undefined);
      return /Workspace Trust Required/.test(error.message);
    });
    assert.deepEqual(confirmations, [dir]);
    assert.equal(chat.draft, 'pretend-trust');
    assert.equal(chat.connected, false);
  }
);

test('Antigravity does not apply an unconfirmed thought level', limits, async (t) => {
  const { chat } = await lab(t).conversation('antigravity');
  const option = chat.choice('thought_level', 'high');
  assert.equal(option.currentValue, 'low');
  await assert.rejects(chat.configure(option, 'high'), /confirm this setting/);
  assert.equal(chat.choice('thought_level', 'high').currentValue, 'low');
});

for (const provider of providers) {
  test(provider + ' transmits an image without user text and keeps a readable history row', limits, async (t) => {
    const { chat } = await lab(t, 'images').conversation(provider);
    const { setup } = require('../composer');
    const { pack } = require('../attachments');
    const image = await pack('sample.png', require('node:fs').readFileSync(require.resolve('../media/icon.png')));
    chat.files.push(image);
    chat.isNew = true;
    const composer = setup({}, new Map(), () => {}, () => true, () => true, {});
    await composer.submit(chat, '');
    await until(() => !chat.pending);
    assert.equal(chat.entries.length, 1);
    assert.equal(chat.entries[0].question, '');
    assert.equal(chat.entries[0].files[0].name, 'sample.png');
    assert.ok(!chat.entries[0].files[0].url);
    assert.match(chat.label, /sample\.png/);
    assert.equal(chat.files.length, 0);
  });
}

for (const provider of providers) {
  test(provider + ' keeps the running model and sends queued text with the selected model', limits, async (t) => {
    const room = await lab(t, 'switch').conversation(provider);
    const { chat } = room;
    const first = provider + '-fixture';
    if (chat.client) {
      chat.models = [first, 'other'].map(id => ({ id, efforts: [] }));
      chat.model = first;
      chat.explicit = true;
    }
    const { result, request } = await startHeld(room, 'hold/model');
    const pick = {type:'model', value:'other'};
    if (chat.client) {
      const composer = require('../composer').setup({}, new Map(), () => {}, () => true, () => true, {});
      await composer.handle(chat, pick);
    } else {
      const {changeOptions} = require('../src/chat/remote-options');
      await changeOptions(chat, pick, {state:{panel:{visible:true}},draw(){}});
    }
    chat.followups.add('queued',false);
    await request('test/release');
    assert.equal((await result).status, 'fulfilled');
    await until(() => !chat.pending && chat.entries.length === 2);
    assert.equal(chat.entries[0].text, first + '/end');
    assert.equal(chat.entries[1].text,'other');
    assert.equal(chat.followups.items.length,0);
  });
}
