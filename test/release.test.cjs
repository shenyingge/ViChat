'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { stage } = require('../scripts/package.cjs');
const { inlineAccess, authorizeInline } = require('../inline-access');
const { removeHistory } = require('../history-removal');
const manifest = require('../package.json');

test('Fresh installs start restricted and workspaces cannot set access policy', () => {
  const properties = manifest.contributes.configuration.properties;
  for (const [key, value] of Object.entries({
    defaultAccess: 'read', confirmFullAccess: true, inlineAccess: 'read'
  })) {
    const option = properties['vichat.' + key];
    assert.equal(option.scope, 'application');
    assert.equal(option.default, value);
  }
  assert.equal(inlineAccess({ get: (_, fallback) => fallback }), 'read');
  assert.equal(inlineAccess({ get: () => 'unknown' }), 'read');
  assert.equal(inlineAccess({ get: () => 'full' }), 'full');
});

test('Full access requires a fresh explicit grant every time', async () => {
  const session = { provider: 'codex', source: { cwd: '/sample' }, access: 'full' };
  const current = () => true;
  assert.equal(await authorizeInline(session, current, async (agent, cwd) => {
    assert.equal(agent, 'codex');
    assert.equal(cwd, '/sample');
    return true;
  }), true);
  assert.equal(await authorizeInline(session, current, async () => undefined), false);
  session.access = 'read';
  assert.equal(await authorizeInline(session, current, assert.fail), true);
  session.access = 'invalid';
  assert.equal(await authorizeInline(session, current, assert.fail), false);
});

test('Switching the provider or losing the selection invalidates permission', async () => {
  const session = { provider: 'cursor', source: { cwd: '/sample' }, access: 'full' };
  let active = true;
  assert.equal(await authorizeInline(session, () => active, async () => {
    session.provider = 'codex';
    return true;
  }), false);
  assert.equal(await authorizeInline(session, () => active, async () => {
    active = false;
    return true;
  }), false);
  assert.equal(await authorizeInline(session, () => active, assert.fail), false);
});

test('Deleting local answers requires a current file and confirmation', async () => {
  const doc = { uri: { scheme: 'file', toString: () => 'file:///sample.js' }, fileName: '/sample.js' };
  const removed = [];
  const db = {
    list: async () => ['a', 'b'].map(id => ({ id, start: 0, time: 1, question: 'Question' })),
    remove: async (uri, id) => removed.push([uri, id])
  };
  const window = {
    activeTextEditor: { document: doc },
    showQuickPick: async rows => [rows[1]],
    showWarningMessage: async () => undefined
  };
  const v = { workspace: { isTrusted: true }, window, l10n: { t: text => text } };
  await removeHistory(v, db, doc);
  assert.deepEqual(removed, []);
  window.showWarningMessage = async () => 'Delete';
  await removeHistory(v, db, doc);
  assert.deepEqual(removed, [['file:///sample.js', 'b']]);
  window.showWarningMessage = async () => { window.activeTextEditor = null; return 'Delete'; };
  await removeHistory(v, db, doc);
  assert.equal(removed.length, 1);
});

for (const variant of ['stable', 'insiders']) {
  test(variant + ' build isolates its API and packages both languages', t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vichat-stage-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const staged = stage(variant, dir);
    const insiders = variant === 'insiders';
    assert.deepEqual(staged.enabledApiProposals, insiders ? ['editorInsets'] : undefined);
    assert.equal(Boolean(staged.contributes.configuration.properties['vichat.inlineComposer']), insiders);
    const read = name => fs.readFileSync(path.join(dir, name), 'utf8');
    const source = path.join(__dirname,'..','src');
    for (const name of fs.readdirSync(source,{recursive:true}).filter(name=>name.endsWith('.js'))) {
      assert.equal(read(path.join('src',name)), fs.readFileSync(path.join(source,name),'utf8'), name);
    }
    const apiFiles = fs.readdirSync(dir).filter(name =>
      name.endsWith('.js') && read(name).includes('createWebviewTextEditorInset'));
    assert.deepEqual(apiFiles, insiders ? ['editor-insets.js'] : []);
    for (const name of ['README.md', 'CHANGELOG.md']) {
      const doc = read(name);
      assert.ok(doc.indexOf('**English**') < doc.indexOf('# Simplified Chinese'));
      assert.match(doc, /\]\(#simplified-chinese\)/);
      assert.match(doc, /# Simplified Chinese[\s\S]*\p{Script=Han}/u);
      assert.doesNotMatch(doc, /\]\([^)]*\.md\)/);
    }
    for (const file of ['THIRD_PARTY_NOTICES.txt', 'media/icon.png', 'package.nls.zh-cn.json',
      'l10n/bundle.l10n.zh-cn.json', 'vendor/jsonc-parser/LICENSE.md', 'cursor-usage.py']) {
      assert.ok(fs.existsSync(path.join(dir, file)), file);
    }
    assert.equal(manifest.enabledApiProposals, undefined);
  });
}

test('Both release histories cover the same versions in the same order', () => {
  function versions(name) {
    const text = fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
    return text.match(/^## \d+\.\d+\.\d+$/gm);
  }
  const original = versions('CHANGELOG.md');
  assert.ok(original.length > 0);
  assert.deepEqual(versions('CHANGELOG.zh-CN.md'), original);
});

test('Release checks reject mismatched tags, local publishers and swapped VSIX packages',()=>{
  const {checkVersion,checkPackage}=require('../scripts/check-release.cjs');
  const tag='v'+manifest.version;
  const pkg={...manifest,publisher:'example'};
  delete pkg.scripts;
  delete pkg.overrides;
  delete pkg.devDependencies;
  checkVersion(pkg,tag,true);
  assert.throws(()=>checkVersion(pkg,'v0.0.0',true));
  assert.throws(()=>checkVersion(pkg,undefined,true));
  assert.throws(()=>checkVersion({...pkg,publisher:'localreview'},tag,true));
  const stable={...pkg,publisher:manifest.publisher};
  const insiders={...stable,enabledApiProposals:['editorInsets']};
  checkPackage(stable,'stable');
  checkPackage(insiders,'insiders');
  assert.throws(()=>checkPackage(insiders,'stable'));
  assert.throws(()=>checkPackage(stable,'insiders'));
});
