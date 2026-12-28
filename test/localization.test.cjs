'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {translator} = require('../localization');
const manifest = require('../package.json');
const en = require('../package.nls.json');
const zh = require('../package.nls.zh-cn.json');
const root = path.join(__dirname,'..');
const template = fs.readFileSync(path.join(root,'chat.html'),'utf8');
const han = /\p{Script=Han}/u;

test('English is the default for missing and unsupported display languages', () => {
  for (const language of [undefined,'en','EN-us','de','ja','zhxyz']) {
    const t = translator(language);
    assert.equal(t.locale,'en');
    assert.equal(t('Model'),'Model');
    assert.equal(han.test(t.html(template)),false);
  }
  for (const language of ['zh','zh-cn','zh-Hans','ZH_CN','zh-TW']) {
    const t = translator(language);
    assert.equal(t.locale,'zh-CN');
    assert.equal(t('Model'),zh['vichat.inline.model.title']);
    assert.ok(han.test(t.reader.Scroll));
    assert.equal(t('Untranslated string'),'Untranslated string');
    assert.equal(t('toString'),'toString');
    assert.ok(t('Start {0} CLI?','$& {1}').includes('$& {1}'));
  }
});

test('Manifest translations cover every placeholder in both languages', () => {
  assert.deepEqual(Object.keys(en).sort(),Object.keys(zh).sort());
  const tokens = new Set([...JSON.stringify(manifest).matchAll(/"%([\w.-]+)%"/g)].map(m=>m[1]));
  assert.deepEqual([...tokens].sort(),Object.keys(en).sort());
  for (const key of tokens) {
    assert.ok(en[key] && zh[key],key);
    assert.equal(han.test(en[key]),false,key);
  }
  assert.equal(manifest.contributes.configuration.properties['vichat.inlineAnswerLanguage'].default,'ui');
});

test('Webviews load translated static and dynamic labels with nonce protection', () => {
  for (const language of ['en','zh-cn']) {
    const t = translator(language);
    const html = t.html(template);
    assert.ok(html.includes('lang="'+t.locale+'"'));
    assert.doesNotMatch(html,/\{\{vi:|%%LANG/);
    assert.equal(han.test(html.match(/id="history"[^>]+/)[0]),language==='zh-cn');
    const script = html.match(/<script nonce="%%NONCE%%">([\s\S]*?)<\/script>/)[1];
    assert.doesNotMatch(script,/</);
    const result = vm.runInNewContext(script+' [viText("Model"),viText.locale,viText("User text")]');
    assert.deepEqual([...result],[t('Model'),t.locale,'User text']);
  }
});

test('Every bundled interface string has a Simplified Chinese translation', () => {
  const ui = require('../l10n/ui.zh-cn.json');
  const web = require('../l10n/web.zh-cn.json');
  const reader = require('../l10n/reader.zh-cn.json');
  const native = require('../l10n/bundle.l10n.zh-cn.json');
  const check = (map,message,file) => {
    assert.ok(Object.hasOwn(map,message) && map[message],file+' missing '+message);
    const tokens = s => s.match(/\{\d+\}/g)?.sort()||[];
    assert.deepEqual(tokens(map[message]),tokens(message),message);
  };
  for (const m of template.matchAll(/\{\{vi:([^}]+)\}\}/g))check(ui,m[1],'chat.html');
  for (const dir of ['.','src','reader','media','media/reader']) {
    const map = dir==='media/reader'?reader:dir==='media'?web:ui;
    for (const name of fs.readdirSync(path.join(root,dir),{recursive:dir==='src'})) {
      if (!name.endsWith('.js')||name.endsWith('.min.js'))continue;
      const file = path.join(root,dir,name);
      const source = fs.readFileSync(file,'utf8');
      new vm.Script(source,{filename:file});
      assert.equal(han.test(source),false,file);
      for (const m of source.matchAll(/\b(viText|l10n\.t)\(\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g)) {
        const key = m[2][0]==='"'?JSON.parse(m[2]):m[2].slice(1,-1).replaceAll('\\n','\n');
        check(m[1]==='viText'?map:native,key,file);
      }
    }
  }
});
