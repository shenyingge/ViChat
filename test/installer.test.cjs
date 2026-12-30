'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {paths, prepare, update, configure, install} = require('../scripts/install-insiders.cjs');
const pkg = require('../package.json');
const {parse} = require('../vendor/jsonc-parser/parser.js');
const grant='enable-proposed-api', location='vichat.codeChatLocation', id='shenyingge.vichat';
function home(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'vi-installer-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return paths(dir, 'darwin');
}
function put(file, value) {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,value);
}
test('Insiders setup preserves JSONC comments, trailing commas, existing IDs, BOM and line endings', t=>{
  const profile=home(t);
  const before='\uFEFF{\r\n // keep\r\n "enable-proposed-api":["a.b",/*other*/"x.y",],\r\n "nested":{"flag":true},\r\n}';
  put(profile.argv,before);
  const change=prepare(profile.argv,grant);
  assert.equal(change.after,before.replace('["a.b"', '["shenyingge.vichat", "a.b"'));
  assert.equal(update('// comment\n{}',grant).match(/shenyingge/g).length,1);
  assert.equal(update('{"enable-proposed-api":["shenyingge.vichat"]}',grant),'{"enable-proposed-api":["shenyingge.vichat"]}');
  assert.equal(parse(update('{"vichat.codeChatLocation":"panel","other":2}',location))[location],'original');
  assert.equal(parse(update('// empty',location))[location],'original');
});
test('Invalid or ambiguous configuration cannot start an install',t=>{
  const profile=home(t);
  for(const value of ['{','[]','false','{"enable-proposed-api":true}','{"enable-proposed-api":[1]}','{"enable-proposed-api":[],"enable-proposed-api":[]}']){
    put(profile.argv,value);
    assert.throws(()=>install({profile,apply:true,cli:()=>assert.fail('Unexpected CLI call')}),/JSONC|Duplicate|array/);
    assert.equal(fs.readFileSync(profile.argv,'utf8'),value);
  }
});
test('Preview never invokes the CLI or writes a profile',t=>{
  const profile=home(t);
  install({profile,apply:false,cli:()=>assert.fail()});
  assert.ok(!fs.existsSync(profile.argv)&&!fs.existsSync(profile.settings));
});
test('Concurrent edits are preserved and earlier changes roll back',t=>{
  const profile=home(t);
  put(profile.argv,'{}');
  const changes=[prepare(profile.argv,grant),prepare(profile.settings,location)];
  put(profile.settings,'{"new":42}');
  assert.throws(()=>configure(changes,path.join(profile.data,'backup')),/changed during installation/);
  assert.equal(fs.readFileSync(profile.argv,'utf8'),'{}');
  assert.equal(fs.readFileSync(profile.settings,'utf8'),'{"new":42}');
});
test('An installation failure, a legacy ID or a newer version leaves all settings untouched',t=>{
  const profile=home(t);
  for(const current of ['localreview.codex-keys@0.42.0',id+'@0.100.0','']){
    const cli=arg=>arg==='--version'?'1.140.0-insider':current;
    assert.throws(()=>install({profile,cli,apply:true,archive:()=>''}),/Legacy|downgrade|verification failed/);
    assert.ok(!fs.existsSync(profile.argv)&&!fs.existsSync(profile.settings));
  }
});
test('The same-version Marketplace build needs replacement and a verified repeat is idempotent',t=>{
  const profile=home(t);
  const manifest=path.join(profile.extensions,id+'-'+pkg.version,'package.json');
  put(manifest,JSON.stringify(pkg));
  put(profile.settings,'{"existing": 1}');
  let installs=0;
  const cli=arg=>{
    if(arg==='--version')return '1.140.0-insider';
    if(arg==='--list-extensions')return id+'@'+pkg.version;
    assert.equal(arg,'--install-extension');
    installs++;
    put(manifest,JSON.stringify({...pkg,enabledApiProposals:['editorInsets']}));
  };
  for(let i=0;i<2;i++)install({profile,cli,apply:true,archive:()=>'fixture.vsix'});
  assert.equal(installs,1);
  assert.deepEqual(JSON.parse(fs.readFileSync(profile.argv)),{[grant]:[id]});
  assert.deepEqual(JSON.parse(fs.readFileSync(profile.settings)),{existing:1,[location]:'original'});
  const backups=path.join(profile.data,'ViChat backups');
  assert.equal(fs.readdirSync(backups).length,1);
  assert.equal(fs.readFileSync(path.join(backups,fs.readdirSync(backups)[0],'settings.json'),'utf8'),'{"existing": 1}');
});
