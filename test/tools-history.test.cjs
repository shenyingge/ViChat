'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveCli, register } = require('../cli-paths');
const { store, locateAll } = require('../inline-store');
const { buildPrompt, timeoutMs } = require('../inline-prompt');
const { chooseHistory } = require('../history-picker');

function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vichat-case-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('An explicit CLI path wins and invalid settings never silently start another tool', t => {
  const home = temporary(t);
  const env = { PATH: home };
  const file = path.join(home, 'custom cli');
  fs.writeFileSync(file, '', {mode: 0o700});
  assert.equal(resolveCli('cursor', '~/custom cli', env, home), file);
  assert.throws(() => resolveCli('codex', './untrusted', env, home));
  assert.throws(() => resolveCli('codex', path.join(home,'missing'), env, home));
  assert.throws(() => resolveCli('cursor', home, env, home));
});

test('Discovery skips a broken link and searches absolute PATH entries', {skip:process.platform==='win32'}, t => {
  const home = temporary(t);
  const bin = path.join(home,'bin');
  fs.mkdirSync(bin);
  fs.symlinkSync(path.join(home,'missing'), path.join(home,'codex'));
  fs.writeFileSync(path.join(bin,'codex'), '', {mode: 0o700});
  const env = { PATH: ['.', home, bin].join(path.delimiter) };
  assert.equal(resolveCli('codex', '', env, home), path.join(bin,'codex'));
});

test('All providers discover native executables in absolute paths with spaces', t => {
  const home = temporary(t);
  const bin = path.join(home, 'sample tools');
  const local = path.join(home, '.local', 'bin');
  for (const dir of [bin,local]) fs.mkdirSync(dir,{recursive:true});
  const env = { PATH: ['.', 'relative', bin].join(path.delimiter) };
  for (const [provider, command] of Object.entries({codex:'codex',cursor:'cursor-agent',antigravity:'agy'})) {
    const filename = command + (process.platform === 'win32' ? '.exe' : '');
    for (const dir of [bin,local]) fs.writeFileSync(path.join(dir,filename),'',{mode:0o700});
    assert.equal(resolveCli(provider,'',env,home),path.join(provider==='codex'?bin:local,filename));
    assert.equal(resolveCli(provider,path.join(bin,filename),env,home),path.join(bin,filename));
  }
});

test('The diagnostics command only uses user settings and opens the selected setting', async () => {
  let handler, opened;
  const mock = {
    workspace:{ getConfiguration:()=>({inspect:()=>({globalValue:process.execPath,workspaceValue:'wrong'})}) },
    commands:{
      registerCommand:(_,fn)=>{handler=fn;},
      executeCommand:(name,value)=>{opened=[name,value];}
    },
    window:{showQuickPick:rows=>{
      assert.ok(rows.every(row=>row.detail===process.execPath));
      return rows[1];
    }},
    l10n:{t:s=>s}
  };
  register(mock,{subscriptions:[]});
  await handler();
  assert.deepEqual(opened,['workbench.action.openSettings','@id:vichat.cursorPath']);
});

test('A null record or damaged JSON does not hide valid answers', async t => {
  const root = temporary(t);
  const db = store(root);
  const item = await db.save('file:///x', { question:'question', answer:'reply', provider:'codex',
    start:1, column:0, code:'code\r\nline' });
  const folder = path.join(root, 'inline-answers', fs.readdirSync(path.join(root,'inline-answers'))[0]);
  for (const [i,value] of ['null','{','{"answer":"incomplete"}'].entries()) {
    fs.writeFileSync(path.join(folder, (item.time+i+1)+'-'+item.id.slice(14)),value);
  }
  const rows = await db.list('file:///x');
  assert.equal(rows.length,1);
  assert.deepEqual(await locateAll(rows,'first\r\nextra\r\ncode\r\nline'),[2]);
  assert.deepEqual(await locateAll(rows,'first\nextra\ncode\nline',()=>true),[null]);
});

test('Language, timeout and previous exchange remain bounded', () => {
  const source = {label:'x',doc:{languageId:'js'},code:'const x = 1;',
    previous:{question:'before',answer:'after',files:['old-attachment']}};
  assert.match(buildPrompt(source,'why','en'), /Prefer English/);
  assert.match(buildPrompt(source,'why','auto'), /language of the user question/);
  const prompt = buildPrompt(source,'why','other');
  assert.match(prompt,/Prefer English/);
  assert.match(buildPrompt(source,'why','zh-CN'), /Simplified Chinese/);
  assert.match(prompt,/before/);
  assert.doesNotMatch(prompt,/old-attachment/);
  for (const [value, expected] of [[30,30000],[900,900000],[29,120000],[901,120000],[NaN,120000]]) {
    assert.equal(timeoutMs({get:()=>value}),expected);
  }
});

test('The native picker only offers follow-up for relocated code and releases its UI', async () => {
  let disposed=false;
  const picker={
    onDidChangeActive(){},onDidAccept(){},onDidHide(){},
    onDidTriggerItemButton(callback){this.trigger=callback;},
    show(){
      assert.equal(this.items[0].buttons,undefined);
      assert.equal(this.items[1].buttons.length,1);
      this.trigger({item:this.items[1]});
    },
    hide(){},dispose(){disposed=true;}
  };
  const v={ThemeIcon:class {},window:{createQuickPick:()=>picker},l10n:{t:text=>text}};
  const choice=await chooseHistory(v,[{item:{}},{item:{range:{start:1}}}],()=>{});
  assert.equal(choice.follow,true);
  assert.ok(disposed);
});

test('Do not reuse a partial selection when its ending is different', async t => {
  const db=store(temporary(t));
  const prefix='x'.repeat(64);
  const item=await db.save('file:///x',{question:'q',answer:'a',provider:'codex',
    start:0,column:0,code:prefix+'a'});
  assert.deepEqual(await locateAll([item],prefix+'b\n'+prefix+'a'),[1]);
});

test('Optional model metadata may be missing or incomplete across CLI versions', async () => {
  const { catalog }=require('../settings');
  const pages=[
    {data:[null,{model:'alpha'},{model:'hidden',hidden:true}],nextCursor:'page-2'},
    {data:[{model:'alpha'},{model:'beta',supportedReasoningEfforts:[null,{reasoningEffort:'low'}]}]}
  ];
  const list=await catalog({call:async()=>pages.shift()});
  assert.deepEqual(list.map(m=>m.id),['alpha','beta']);
  assert.deepEqual(list[0].efforts,[]);
  assert.deepEqual(list[1].efforts,['low']);
});

test('A repeating model cursor fails instead of requesting pages forever', async () => {
  const { catalog }=require('../settings');
  let count=0;
  const client={call:async()=>{
    if(++count>3)throw Error('Unbounded model requests');
    return {data:[],nextCursor:'same'};
  }};
  await assert.rejects(catalog(client),/model list did not finish/);
  assert.equal(count,2);
});
