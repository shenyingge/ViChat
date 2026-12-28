'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs');
const { loadTransport, cleanUpTransport } = require('./fixtures/transport.cjs');
const { Link, parseModels } = loadTransport('acp');
const {RemoteChat}=require('../remote');
const {Followups}=require('../followups');
const {options}=require('../cli-options');
const cli=require('../cli-paths');
const quotas=require('../quotas');
const fixture={timeout:12000};

async function create(t,provider='antigravity',approve=async()=>false){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vi-acp-'));
  const file=path.join(dir,'test cli');
  fs.copyFileSync(path.join(__dirname,'fixtures/acp.cjs'),file);
  fs.chmodSync(file,0o700);
  t.mock.method(cli,'executable',()=>file);
  const saved=[];
  const chat=new RemoteChat({provider,cwd:dir},()=>{},row=>saved.push(row),approve);
  chat.followups=new Followups(chat,()=>{},()=>{});
  cleanUpTransport(t, dir, chat);
  await chat.connectWithTrust();
  return {chat,saved};
}

for(const provider of ['antigravity','cursor']){
  test(provider+' scopes streamed text and session IDs to its own conversation',fixture,async t=>{
    const {chat,saved}=await create(t,provider);
    await chat.send('hello');
    assert.equal(chat.entries.length,1);
    assert.equal(chat.entries[0].text,'First second');
    assert.equal(saved.at(-1).provider,provider);
    assert.equal(saved.at(-1).restrictedMode,'plan');
    assert.ok(!Object.hasOwn(saved.at(-1),'entries'));
  });
  test(provider+' sends extracted text and the original image in separate ACP blocks',fixture,async t=>{
    const {chat}=await create(t,provider);
    const data='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const image=await require('../attachments').pack('pixel.png',Buffer.from(data,'base64'));
    chat.files.push({name:'file.pdf',kind:'PDF text',text:'Marker 728641'},image);
    await chat.send('mixed attachments');
    const blocks=JSON.parse(chat.entries[0].text);
    assert.equal(blocks.length,2);
    assert.equal(blocks[0].type,'text');
    assert.match(blocks[0].text,/Marker 728641/);
    assert.ok(!blocks[0].text.includes(data));
    assert.deepEqual(blocks[1],{type:'image',mimeType:'image/png',data});
    assert.equal(chat.entries[0].files.length,2);
    assert.ok(chat.entries[0].files.every(f=>!f.url&&!f.text));
  });
  test(provider+' keeps the draft and files if the CLI cannot accept images',fixture,async t=>{
    const {chat}=await create(t,provider);
    chat.image=false;
    const file={name:'pixel.png',url:'data:image/png;base64,AA=='};
    chat.files.push(file);
    await assert.rejects(chat.send('image question'),/image support/);
    assert.equal(chat.draft,'image question');
    assert.deepEqual(chat.files,[file]);
    assert.equal(chat.entries.length,0);
    assert.equal(chat.pending,undefined);
  });
  test(provider+' preserves partial text, the draft and attachments on abrupt process exit',fixture,async t=>{
    const {chat}=await create(t,provider);
    const file=await require('../attachments').pack('sample.txt',Buffer.from('data'));
    chat.files.push(file);
    const sending=chat.send('disconnect');
    chat.followups.add('later',false);
    await assert.rejects(sending);
    assert.equal(chat.modelError,true);
    assert.equal(chat.connected,false);
    assert.deepEqual(chat.files,[file]);
    assert.equal(chat.draft,'disconnect');
    assert.equal(chat.entries.at(-1).text,'Partial');
    assert.ok(chat.followups.items[0].paused);
    await chat.connect();
    assert.equal(chat.connected,true);
    assert.equal(chat.modelError,false);
    assert.equal(chat.entries.length,1);
    assert.equal(chat.draft,'disconnect');
    assert.equal(chat.pending,undefined);
  });
}

test('Idle ACP exit signals retry before the next prompt',fixture,async t=>{
  const {chat}=await create(t);
  await assert.rejects(chat.link.request('test/exit',{}));
  assert.equal(chat.modelError,true);
  assert.equal(chat.connected,false);
  assert.match(chat.writerMessage,/Retry/);
  await chat.connect();
  assert.equal(chat.modelError,false);
  await chat.send('hello');
  assert.equal(chat.entries.length,1);
});

test('ACP stop cancels an active turn and pauses pending follow-ups',fixture,async t=>{
  const {chat}=await create(t);
  const sending=chat.send('wait');
  chat.followups.add('later',false);
  await chat.stop();
  await sending;
  assert.equal(chat.pending,undefined);
  assert.match(chat.entries[0].notice,/stopped/);
  assert.ok(chat.followups.items[0].paused);
});

test('Model, mode and reasoning changes require matching ACP acknowledgements',fixture,async t=>{
  const {chat,saved}=await create(t);
  await assert.rejects(chat.pick('two'),/confirm the selected model/);
  await assert.rejects(chat.configure(chat.choice('thought_level','high'),'high'),/confirm this setting/);
  await assert.rejects(chat.configure(chat.choice('mode','default'),'default'),/confirm the mode/);
  assert.equal(chat.model,'one');
  assert.equal(chat.restrictedMode,'plan');
  assert.equal(saved.length,0);
});

test('Declining an edit yields a permission notice and no empty-answer warning',fixture,async t=>{
  const {chat}=await create(t);
  await chat.send('permission');
  assert.match(chat.entries.at(-1).notice,/Permission declined/);
  await chat.send('hello');
  assert.equal(chat.entries.at(-1).notice,'');
});

test('A one-time decision applies only to its own permission request',fixture,async t=>{
  let count=0;
  const {chat}=await create(t,'antigravity',async()=>++count===1?'allow_once':false);
  await chat.send('permission');
  assert.equal(chat.entries[0].text,'Approved');
  await chat.send('permission');
  assert.match(chat.entries[1].notice,/declined/);
  assert.equal(count,2);
});

test('Malformed permission IDs and approval handler errors never grant access',async()=>{
  for(const approve of [()=>true,()=>{throw Error('cancelled')}]){
    const link=new Link('antigravity',process.cwd(),approve);
    const sent=[];
    link.write=m=>sent.push(m);
    await link.receive({id:1,method:'session/request_permission',params:{sessionId:'a',options:[
      {kind:'allow_once',optionId:'x'},{kind:'allow_always',optionId:'x'}
    ]}});
    assert.equal(sent[0].result.outcome.outcome,'cancelled');
  }
});

test('Nested model and reasoning options preserve IDs and drop unrelated config keys',()=>{
  const data={configOptions:[
    {id:'model',category:'model',type:'select',currentValue:'a',options:[{options:[{value:'a',name:'A'}]}]},
    {id:'thought_level',type:'select',options:[{options:[{value:'high',name:'High'}]}]},
    {id:'other',type:'select',options:[{value:'other'}]}
  ]};
  assert.equal(parseModels(data).models[0].id,'a');
  assert.deepEqual(options(data).map(o=>o.options[0].value),['high']);
});

test('Quota parsers accept valid windows and reject broken or out-of-range values',()=>{
  const raw={status:'SUCCESS',command:{data:{groups:[{name:'Gemini',buckets:[
    {window:'weekly',remaining_fraction:.35},{window:'5h',remaining_fraction:1.4}
  ]}]}}};
  assert.equal(quotas.agy(raw).windows.length,1);
  assert.equal(quotas.agy(raw).windows[0].remaining,35);
  assert.throws(()=>quotas.agy({status:'ERROR'}));
  assert.equal(quotas.cursor('Included 37.5% used').windows[0].remaining,62.5);
  assert.throws(()=>quotas.cursor('No data'));
});

test('A late quota response cannot overwrite the active provider',async()=>{
  let active='cursor';
  const pending=Promise.withResolvers(),seen=[];
  const q=quotas.quotas(m=>seen.push(m),()=>active,provider=>provider==='cursor'?pending.promise:{windows:[],checked:Date.now()});
  const first=q.refresh();
  active='antigravity';
  await q.refresh();
  pending.resolve({windows:[],checked:Date.now()});
  await first;
  assert.equal(seen.at(-1).provider,'antigravity');
  q.dispose();
});
