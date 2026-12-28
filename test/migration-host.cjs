'use strict';
const v = require('vscode');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

exports.activate = async context => {
  const root = path.dirname(context.extensionPath);
  assert.equal(context.extensionMode, v.ExtensionMode.Development);
  assert.equal(fs.realpathSync(path.join(root, 'profile')), fs.realpathSync(context.globalStorageUri.fsPath.split(path.sep + 'User' + path.sep)[0]));
  assert.equal(context.extension.id, process.env.VICHAT_EXPECTED_ID);
  assert.equal(context.extension.packageJSON.version, process.env.VICHAT_EXPECTED_VERSION);
  try {
    require('./main.js').activate(context);
    await check(context);
  } catch (error) {
    fs.writeFileSync(path.join(root, 'failed'), error.stack);
  } finally {
    await v.commands.executeCommand('workbench.action.quit');
  }
};

async function check(context) {
  const phase = process.env.VICHAT_MIGRATION;
  const old = phase === 'export' || phase === 'rollback';
  const id = old ? 'localreview.codex-keys' : 'shenyingge.vichat';
  const ext = v.extensions.getExtension(id);
  const cwd = v.workspace.workspaceFolders[0].uri.fsPath;
  const root = path.dirname(cwd);
  assert.ok(fs.existsSync(path.join(root, 'profile/User/globalStorage/state.vscdb')), 'Expected persistent storage');
  assert.equal(fs.realpathSync(ext.extensionPath), fs.realpathSync(path.join(root, 'extension')));
  assert.equal(ext.packageJSON.version, old ? '0.42.0' : process.env.VICHAT_EXPECTED_VERSION);
  const state = context.globalState;
  const storage = context.globalStorageUri.fsPath;
  assert.equal(path.basename(storage), id);
  assert.equal(fs.realpathSync(storage.split(path.sep + 'User' + path.sep)[0]), fs.realpathSync(path.join(root, 'profile')));
  const load = file => require(path.join(ext.extensionPath, file));
  const { exportBackup, importBackup } = load('src/sessions/backup');
  const history = load('inline-store').store(storage);
  const backup = path.join(root, 'bridge.vichat-backup');
  const uri = v.Uri.file(path.join(cwd, 'sample.js')).toString();
  const pref = 'vichat.inline.preferences.v1.cursor';
  const grant = 'vichat.mode.v1.' + 'a'.repeat(64);
  const row = { id: 'acp:cursor:sample', provider: 'cursor', sid: 'sample', cwd, name: 'Offline' };
  const save = answer => history.save(uri, { question: 'What?', answer, provider: 'cursor', code: 'sample', start: 0, column: 0 });
  const commands = await v.commands.getCommands(true);
  for (const name of ['vichat.exportBackup', 'vichat.importBackup']) assert.ok(commands.includes(name));
  if (phase === 'export') {
    await state.update('vichat.acp.v1', [row]);
    await state.update('vichat.localDirs', [cwd]);
    await state.update(pref, { model: 'sample' });
    await state.update(grant, 'agent');
    await save('Original');
    await exportBackup(storage, state, backup);
  } else if (phase === 'import') {
    assert.deepEqual(await history.list(uri), []);
    assert.equal(state.get(pref), undefined);
    assert.deepEqual(await importBackup(storage, state, backup), { added: 4, skipped: 0 });
    await save('New');
  } else if (phase === 'reload' || phase === 'return') {
    assert.deepEqual(await importBackup(storage, state, backup), { added: 0, skipped: 4 });
  } else assert.equal(phase, 'rollback');
  assert.deepEqual((await history.list(uri)).map(item => item.answer).sort(), old ? ['Original'] : ['New', 'Original']);
  assert.deepEqual(state.get('vichat.localDirs'), [cwd]);
  assert.deepEqual(state.get(pref), { model: 'sample' });
  assert.equal(state.get(grant), old ? 'agent' : undefined);
  assert.deepEqual(load('src/sessions/index-store').createIndex(storage, state, assert.fail).list(), [row]);
  assert.ok(!fs.existsSync(path.join(root, 'prompt-received')));
  fs.writeFileSync(path.join(root, 'passed'), id + ' ' + phase + ' verified');
}
