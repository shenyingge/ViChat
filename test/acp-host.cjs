'use strict';
// Real ACP tests run only in two disposable Extension Development Hosts.
const v = require('vscode');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {randomInt} = require('node:crypto');
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));

exports.run = async function(){
  const role = process.env.VICHAT_TEST_ROLE, provider = process.env.VICHAT_TEST_PROVIDER;
  assert.ok(['A','B'].includes(role)&&['cursor','antigravity'].includes(provider));
  const cwd = fs.realpathSync(v.workspace.workspaceFolders[0].uri.fsPath);
  const file = name=>path.join(path.dirname(cwd),name);
  const report = line=>fs.appendFileSync(file(role+'.log'),role+' '+line+'\n');
  const savedSource = fs.readFileSync(path.join(cwd,'sample.js'),'utf8');
  assert.match(savedSource,/^const marker = [6-8]\d{5};\n$/);
  assert.equal(path.basename(cwd),'project-'+role);
  const pkg = require('../package.json');
  const ext = v.extensions.getExtension(pkg.publisher+'.'+pkg.name);
  assert.equal(fs.realpathSync(ext.extensionPath),file(role+'ext'));
  await ext.activate();
  const local = id=>require(path.join(ext.extensionPath,id));
  const {RemoteChat}=local('remote');
  const {Followups}=local('followups');
  const {createIndex}=local('src/sessions/index-store');
  const {startupSession}=local('src/sessions/startup');
  const shared=file('shared-storage');
  const index=createIndex(shared,{get:()=>[]},()=>check(false,'shared index warning'));
  let chat,record,streams=0,denied=0;
  const bad=[];
  function check(ok,label){
    report((ok?'PASS ':'FAIL ')+label);
    if(!ok)bad.push(label);
  }
  const draw=(_,reason)=>{if(reason==='stream')streams++};
  const open=async previous=>{
    chat=new RemoteChat({cwd,provider,...previous},draw,row=>{record=row;check(index.save(row),'save session metadata')},async()=>{
      denied++;return false;
    },async(_,requested)=>fs.realpathSync(requested)===cwd?cwd:undefined);
    chat.followups=new Followups(chat,draw,()=>check(false,'queue dispatch'));
    await chat.connectWithTrust();
  };
  const mode=()=>chat.cliOptions.find(x=>x.category==='mode');
  const target=provider==='cursor'?'ask':'plan';
  async function restrict(){
    if(mode()?.currentValue!==target)await chat.configure(chat.choice(mode()?.id,target),target);
    assert.equal(mode()?.currentValue,target);
  }
  async function until(fn,label){
    const deadline=Date.now()+85000;
    while(!fn()){
      if(Date.now()>deadline)throw Error('Timeout waiting for '+label);
      await wait(80);
    }
  }
  function verify(row,number){
    return !!row&&!row.notice&&row.text.match(/\b\d{6}\b/g)?.join('')===String(number);
  }
  try{
    report('VS Code '+v.version+' '+v.env.language+' '+provider);
    await open();
    const primary=chat.model;
    check(chat.models.length>0&&chat.models.some(x=>x.id===primary),'model catalog ('+chat.models.length+')');
    await restrict();
    if(role==='A'){
      const other=chat.models.find(m=>m.id!==primary&&m.id!=='@default'&&
        (provider==='cursor'?(m.id.startsWith('composer-')||m.id==='default'):m.id.startsWith('gemini-')));
      if(other){
        await chat.pick(other.id);
        check(chat.model===other.id,'model switch');
        await chat.pick(primary);
        check(chat.model===primary,'restore original model');
      }else report('SKIP no compatible alternate model');
      const level=chat.cliOptions.find(x=>x.category==='thought_level'||x.id==='reasoning');
      if(level?.options.length>1){
        const choice=level.options.find(x=>x.value!==level.currentValue).value;
        await chat.configure(level,choice);
        check(chat.cliOptions.find(x=>x.id===level.id)?.currentValue===choice,'reasoning option');
      }else report('SKIP reasoning unavailable for this model');
      await restrict();
    }
    fs.writeFileSync(file(role+'.ready'),'ready');
    await until(()=>fs.existsSync(file((role==='A'?'B':'A')+'.ready'))||fs.existsSync(file('failed')),'peer');
    const marker=role==='A'?randomInt(100000,400000):Number(savedSource.match(/\d+/)[0]);
    if(role==='A')chat.files.push(await local('attachments').pack('input.txt',Buffer.from('marker = '+marker)));
    const question=role==='A'?'Read the attached text. Return only the six digits of marker. Do not use tools.':
      'Use the file reader to read only sample.js in this project. Return only the six digits of marker. No edits or shell commands.';
    const more='Without tools add one to the six-digit number in your last answer. Return only the resulting digits.';
    const start=Date.now();
    const first=chat.send(question);
    if(role==='B')chat.followups.add(more,false);
    await first;
    check(verify(chat.entries[0],marker),(role==='A'?'text attachment':'workspace read')+' in '+(Date.now()-start)+' ms');
    if(role==='A'){
      assert.ok(record?.sid);
      const sid=record.sid;
      chat.close();
      const restored=startupSession(record.id,v.workspace,index.list);
      assert.equal(restored?.sid,sid);
      await open(restored);
      check(chat.sid===sid&&mode()?.currentValue===target,'resume in restricted mode');
      check(verify(chat.entries.at(-1),marker),'restore answer');
      await restrict();
      await chat.send(more);
    }else await until(()=>!chat.pending&&!chat.followups.items.length,'queued response');
    check(verify(chat.entries.at(-1),marker+1)&&chat.entries.length===2,role==='A'?'follow-up after restart':'queued follow-up');
    check(fs.readFileSync(path.join(cwd,'sample.js'),'utf8')===savedSource,'unchanged source');
    fs.writeFileSync(file(role+'.saved'),'ok');
    await until(()=>fs.existsSync(file((role==='A'?'B':'A')+'.saved'))||fs.existsSync(file('failed')),'peer save');
    const records=createIndex(shared,{get:()=>[]},assert.fail).list();
    check(records.length===2&&new Set(records.map(r=>r.cwd)).size===2&&records.some(r=>r.id===record.id),'two distinct sessions in shared storage');
    report('stream redraws '+streams+', permission requests denied '+denied);
    if(bad.length)throw Error('Some assertions failed');
    fs.writeFileSync(file(role+'.pass'),'ok');
  }catch(error){
    fs.writeFileSync(file('failed'),'failed');
    report('ERROR '+String(error.message).replaceAll(cwd,'[project]').replaceAll(process.env.HOME,'~').replace(/[\w.+-]+@[\w.-]+/g,'[account]').slice(0,150));
    throw error;
  }finally{chat?.close()}
};
