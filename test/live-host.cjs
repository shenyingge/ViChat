'use strict';
const v = require('vscode');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {randomInt} = require('node:crypto');
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));

exports.run = async function () {
  const role = process.env.VICHAT_TEST_ROLE;
  assert.ok(['A','B'].includes(role));
  const first = role==='A';
  const cwd = v.workspace.workspaceFolders[0].uri.fsPath;
  const root = path.dirname(cwd);
  const file = name => path.join(root,name);
  const report = event => fs.appendFileSync(file(role+'.log'),role+' '+event+'\n');
  function signal(name,data='ok') {
    fs.writeFileSync(file(name+'.tmp'),data);
    fs.renameSync(file(name+'.tmp'),file(name));
  }
  async function until(check,label) {
    for(let i=0;i<800;i++){
      if(fs.existsSync(file('failed')))throw Error('Peer failed');
      if(await check())return;
      await wait(100);
    }
    throw Error('Timeout waiting for '+label);
  }
  async function receive(name){
    await until(()=>fs.existsSync(file(name)),name);
    return fs.readFileSync(file(name),'utf8');
  }
  let client,chat,ownId,previous;
  try {
    const pkg = require('../package.json');
    const ext = v.extensions.getExtension(pkg.publisher+'.'+pkg.name);
    assert.equal(fs.realpathSync(ext.extensionPath),fs.realpathSync(file(role+'ext')));
    assert.equal(fs.readFileSync(path.join(cwd,'sample.js'),'utf8'),'const sample = 41 + 1;\n');
    const {Conversation} = require(path.join(ext.extensionPath,'conversation.js'));
    client = (await ext.activate()).client;
    previous = client.notify;
    client.notify = (event,data)=>chat?.notify(event,data);
    let state;
    function open(id) {
      chat = new Conversation(client,{id,cwd},undefined,(_,reason)=>{if(reason)state=reason});
    }
    async function ask(question,expected) {
      const start = Date.now();
      await chat.send(question);
      await until(()=>!chat.pending,'response');
      assert.equal(state,'done');
      assert.equal(chat.entries.at(-1).text.trim(),expected);
      assert.ok(!client.attached.has(chat.id));
      report('verified answer in '+(Date.now()-start)+' ms');
    }
    report('VS Code '+v.version+' '+v.env.language);
    open();
    const marker=String(randomInt(first?100000:500000,first?500000:999999));
    signal(role+'.ready');
    await receive((first?'B':'A')+'.ready');
    await ask('Without tools, evaluate this JavaScript expression and reply only with the result in digits. (x => x + 7)('+String(Number(marker)-7)+')',marker);
    ownId = chat.id;
    signal(role+'.id',ownId);
    const peerId = await receive((first?'B':'A')+'.id');
    assert.notEqual(ownId,peerId);
    if(first){
      await client.attach(ownId,cwd);
      signal('locked');
      await receive('blocked');
      client.release(ownId);
      signal('released');
      await receive('resumed');
      for(let n=0;n<10;n++) {
        await chat.load();
        assert.equal(chat.entries.length,2);
        assert.equal(new Set(chat.entries.map(entry=>entry.id)).size,2);
        assert.equal(chat.entries[1].text.trim(),String(Number(marker)+1));
      }
      report('10 history refreshes without duplicates');
      signal('verified');
    }else{
      open(peerId);
      await receive('locked');
      await chat.load();
      assert.equal(chat.entries.length,1);
      const cached = chat.entries[0].text.trim();
      assert.match(cached,/^[1-4]\d{5}$/);
      const draft = 'Unsent draft';
      const attachment = {id:'sample',name:'sample.txt',text:'Offline only'};
      chat.draft=draft;
      chat.files=[attachment];
      // A failed lock must never turn this check into a fourth model request.
      const original=client.send;
      client.send=()=>assert.fail('Unexpected dispatch during lock conflict');
      try { await chat.send(draft); } finally { client.send=original; }
      assert.equal(chat.writerBusy,true);
      assert.equal(chat.draft,draft);
      assert.deepEqual(chat.files,[attachment]);
      assert.equal(chat.pending,undefined);
      assert.equal(chat.entries.length,1);
      chat.draft='';
      chat.files=[];
      report('concurrent writer rejected, draft and attachment restored');
      signal('blocked');
      await receive('released');
      await chat.reconnect();
      assert.equal(chat.writerBusy,false);
      assert.equal(chat.entries.length,1);
      assert.equal(chat.entries[0].text.trim(),cached);
      assert.ok(!client.attached.has(peerId));
      report('reconnected without replay');
      await ask('Do not use tools. Add one to the number in your previous reply. Reply only with the resulting digits.',String(Number(cached)+1));
      report('resumed the other window’s conversation');
      signal('resumed');
      await receive('verified');
    }
    signal(role+'.pass');
  } catch(error) {
    report('failed '+(error.code||error.name)+' '+String(error.message).slice(0,140).replaceAll(root,'[temp]'));
    signal('failed');
    throw error;
  } finally {
    if(client){
      client.release(chat?.id);
      if(ownId)await client.call('thread/archive',{threadId:ownId}).catch(()=>report('test chat still visible'));
      client.notify=previous;
      client.close();
    }
  }
};
