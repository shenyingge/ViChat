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
    assert.equal(staged.contributes.configuration.properties['vichat.inlineComposer'].default, true);
    const location = staged.contributes.configuration.properties['vichat.codeChatLocation'];
    assert.equal(location.default,'inline');
    assert.deepEqual(location.enum,['inline','original','panel']);
    const toolbar = staged.contributes.menus['comments/commentThread/title'];
    for (const id of ['inline.files','replyInline','expandAnswer','stopInline','askDismiss']) {
      const action = toolbar.find(a=>a.command==='vichat.'+id);
      assert.ok(action.when.includes('commentController == vichat.ask'));
      assert.ok(staged.contributes.commands.find(c=>c.command===action.command)?.icon);
    }
    const [panel] = staged.contributes.views['vichat-questions'];
    assert.equal(panel.id, 'vichat.codePanel');
    assert.equal(panel.when, 'isWorkspaceTrusted && vichat.codePanelOpen');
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
      assert.doesNotMatch(doc, /\]\((?!https:\/\/|#)/);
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
  const pkg={...manifest};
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

test('Release preflight requires a public reviewed main commit and the exact store identity', () => {
  const { checkTarget } = require('../scripts/check-target.cjs');
  const sha = 'a'.repeat(40);
  const env = {
    GITHUB_EVENT_NAME: 'push', GITHUB_REF_TYPE: 'tag', GITHUB_REPOSITORY: 'shenyingge/ViChat',
    GITHUB_REF_NAME: 'v' + manifest.version, GITHUB_REF: 'refs/tags/v' + manifest.version,
    GITHUB_SHA: sha, APPROVED_SHA: sha, MAIN_SHA: sha,
    RELEASE_ENABLED: 'true', MARKETPLACE_ENABLED: 'true', REPOSITORY_VISIBILITY: 'public'
  };
  checkTarget(env);
  for (const flag of ['', 'false']) checkTarget({ ...env, MARKETPLACE_ENABLED: flag });
  for (const key of Object.keys(env)) assert.throws(() => checkTarget({ ...env, [key]: undefined }), key);
  for (const [key, value] of Object.entries({
    GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF_TYPE: 'branch', GITHUB_REPOSITORY: 'other/ViChat',
    GITHUB_REF_NAME: 'v9.9.9', GITHUB_REF: 'refs/heads/main', GITHUB_SHA: 'b'.repeat(40),
    APPROVED_SHA: 'c'.repeat(40), MAIN_SHA: 'd'.repeat(40), REPOSITORY_VISIBILITY: 'private',
    RELEASE_ENABLED: 'false', MARKETPLACE_ENABLED: 'yes'
  })) assert.throws(() => checkTarget({ ...env, [key]: value }), key);
  for (const props of [{ publisher: 'other' }, { name: 'codex-keys' }, { displayName: 'Example' }])
    assert.throws(() => checkTarget(env, { ...manifest, ...props }));
});
