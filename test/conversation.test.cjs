'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Conversation } = require('../conversation');
const { Followups } = require('../followups');
const files = require('../attachments');

function setup(overrides = {}) {
  const calls = [];
  const client = {
    attach: async () => 'thread',
    send: async (id, text) => { calls.push(['send', text]); return { turn: { id: 'turn' } }; },
    stop: async () => calls.push(['stop']),
    release: () => calls.push(['release']),
    turns: async () => ({ data: [] }),
    ...overrides
  };
  const chat = new Conversation(client, { cwd: process.cwd() }, null, () => {});
  chat.followups = new Followups(chat, () => {}, () => {});
  return { chat, calls };
}

test('Stopping while attaching prevents transmission and restores the draft', async () => {
  const { chat, calls } = setup();
  chat.files.push(await files.pack('example.txt', Buffer.from('sample')));
  const pending = chat.send('unsent');
  await chat.stop();
  await pending;
  assert.deepEqual(calls, [['release']]);
  assert.equal(chat.pending, undefined);
  assert.equal(chat.draft, 'unsent');
  assert.equal(chat.files.length, 1);
});

test('Repeated stop requests interrupt the same turn only once', async () => {
  const { chat, calls } = setup();
  await chat.send('one');
  await Promise.all([chat.stop(), chat.stop()]);
  assert.equal(calls.filter(([type]) => type === 'stop').length, 1);
});

test('A failed interrupt remains retryable', async () => {
  let attempts = 0;
  const { chat } = setup({ stop: async () => { if (!attempts++) throw Error('offline'); } });
  await chat.send('one');
  await assert.rejects(chat.stop());
  await chat.stop();
  assert.equal(attempts, 2);
});

test('A model validation error keeps the queued message and pauses later messages', async () => {
  const { chat } = setup();
  chat.models = [{ id: 'available' }];
  chat.model = 'retired'; chat.explicit = true;
  chat.followups.items = [{ id: 'a', text: 'first' }, { id: 'b', text: 'second' }];
  await chat.followups.next();
  assert.deepEqual(chat.followups.items.map(x => x.text), ['first', 'second']);
  assert.ok(chat.followups.items.every(x => x.paused));
});

test('A transport rejection restores a queued message exactly once', async () => {
  const { chat } = setup({ send: async () => { throw Error('offline'); } });
  chat.followups.items = [{ id: 'a', text: 'first' }];
  await chat.followups.next();
  assert.equal(chat.followups.items.length, 1);
  assert.equal(chat.followups.items[0].text, 'first');
  assert.ok(chat.followups.items[0].paused);
});

test('A mismatched turn acknowledgement keeps steering text for review', async () => {
  const { chat } = setup({ call: async () => ({ turnId: 'different' }) });
  await chat.send('first');
  chat.followups.items = [{ id: 'b', text: 'second' }];
  await chat.followups.steer('b');
  assert.equal(chat.pending.question, 'first');
  assert.equal(chat.followups.items[0].paused, true);
});

test('Two different images with the same name survive pasting twice', async () => {
  const list = [];
  for (const bytes of [[255,216,255,1],[255,216,255,2],[255,216,255,1]]) {
    files.add(list, await files.pack('pasted.jpg', Buffer.from(bytes)));
  }
  assert.equal(list.length, 2);
});

test('The 8 item limit rejects new files but ignores existing duplicates', async () => {
  const list = [];
  for (let i = 0; i < 8; i++) files.add(list, await files.pack(String(i), Buffer.from('sample')));
  files.add(list, list[0]);
  assert.equal(list.length, 8);
  assert.throws(() => files.add(list, { name: 'extra', text: 'sample' }));
});

test('A stopped turn never automatically starts a new queued prompt', async () => {
  const { chat, calls } = setup();
  await chat.send('one');
  await chat.stop();
  chat.followups.add('two', false);
  chat.notify('turn/completed', { threadId: 'thread', turn: { id: 'turn', status: 'completed' } });
  assert.equal(chat.pending, undefined);
  assert.ok(chat.followups.items[0].paused);
  assert.equal(calls.filter(([kind]) => kind === 'send').length, 1);
});

function turn(id,text='answer') {
  return {id:String(id),status:'completed',items:[
    {type:'userMessage',content:[{type:'text',text:'question '+id}]},
    {type:'agentMessage',text}
  ]};
}

test('Loss of a writer preserves streamed text, attachments and newer drafts without automatic replay',async()=>{
  const {chat,calls}=setup({turns:async()=>({data:[turn('turn','verified reply')]})});
  const attachment=await files.pack('example.txt',Buffer.from('sample'));
  chat.files.push(attachment);
  await chat.send('original');
  chat.draft='next question';
  chat.followups.add('queued',false);
  chat.notify('item/agentMessage/delta',{threadId:'thread',turnId:'turn',itemId:'one',delta:'partial'});
  chat.notify('disconnected',{threadId:'other'});
  assert.ok(chat.pending);
  chat.notify('disconnected',{threadId:'thread'});
  assert.equal(chat.partialAnswer,'partial');
  assert.equal(chat.deliveryUnknown,true);
  assert.equal(chat.draft,'next question');
  assert.deepEqual(chat.files,[attachment]);
  assert.deepEqual(chat.followups.items.map(item=>item.text),['original','queued']);
  assert.ok(chat.followups.items.every(item=>item.paused));
  await chat.followups.next(chat.followups.items[0].id);
  await assert.rejects(chat.send('do not send'),/Reconnect/);
  await chat.reconnect();
  assert.equal(chat.deliveryUnknown,false);
  assert.equal(chat.entries[0].text,'verified reply');
  assert.equal(chat.draft,'next question');
  assert.equal(chat.followups.items.length,2);
  assert.equal(calls.filter(([kind])=>kind==='send').length,1);
});

test('A lost start acknowledgement blocks replay until a consistent snapshot is available',async()=>{
  let status='inProgress';
  const {chat,calls}=setup({send:async()=>{throw Error('timeout')},
    turns:async()=>({data:[{...turn('original'),status}]})});
  await assert.rejects(chat.send('draft'),/timeout/);
  assert.equal(chat.deliveryUnknown,true);
  await assert.rejects(chat.reconnect(),/generating/);
  assert.equal(chat.deliveryUnknown,true);
  status='completed';
  await chat.reconnect();
  assert.equal(chat.deliveryUnknown,false);
  assert.equal(chat.draft,'draft');
  assert.equal(chat.entries.length,1);
  assert.equal(calls.filter(([kind])=>kind==='release').length,3);
});

test('An explicit rejection before dispatch does not require delivery reconciliation', async()=>{
  const {chat}=setup({send:async()=>{throw Object.assign(Error('rejected'),{code:'RPC_REJECTED'})}});
  await assert.rejects(chat.send('draft'),/rejected/);
  assert.equal(chat.draft,'draft');
  assert.ok(!chat.deliveryUnknown);
});

test('1,200 turns survive pagination and unchanged polls without duplicate redraws', async()=>{
  const all=Array.from({length:1200},(_,i)=>turn(1200-i));
  let draws=0;
  const {chat}=setup({
    read:async()=>({updatedAt:1}),
    turns:async(_,cursor)=>{
      const offset=Number(cursor||0);
      return {data:all.slice(offset,offset+6),nextCursor:offset+6<all.length?String(offset+6):null};
    }
  });
  chat.id='long';
  chat.changed=()=>draws++;
  await chat.load();
  for(let i=0;i<199;i++)await chat.load(true);
  assert.equal(chat.entries.length,1200);
  assert.equal(new Set(chat.entries.map(row=>row.id)).size,1200);
  assert.equal(chat.entries[0].id,'1');
  assert.equal(chat.entries.at(-1).id,'1200');
  const before=draws;
  for(let i=0;i<100;i++)await chat.load(false,false);
  assert.equal(draws,before);
  all.unshift(turn(1201));
  await chat.load();
  assert.equal(chat.entries.length,1201);
  all.shift();
  await chat.load();
  assert.equal(chat.entries.length,1200);
  assert.equal(chat.entries.at(-1).id,'1200');
});

test('Repeated history cursors fail without discarding previously loaded turns',async()=>{
  const {chat}=setup({turns:async()=>({data:[turn(1)],nextCursor:'stuck'})});
  chat.id='thread';
  await chat.load();
  await assert.rejects(chat.load(true),/pagination/);
  assert.equal(chat.entries.length,1);
  assert.equal(chat.loading,false);
});
