'use strict';
const v = require('vscode');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');

exports.run = async () => {
  try {
    const pkg = require('../package.json');
    const ext = v.extensions.getExtension(pkg.publisher + '.' + pkg.name);
    const cwd = v.workspace.workspaceFolders[0].uri.fsPath;
    const root = path.dirname(cwd);
    const provider = process.env.VICHAT_RESTORE_FIXTURE;
    assert.ok(['antigravity', 'cursor'].includes(provider));
    assert.equal(fs.realpathSync(ext.extensionPath), fs.realpathSync(path.join(root, 'extension')));
    const config = v.workspace.getConfiguration('vichat');
    assert.equal(
      fs.realpathSync(config.get(provider + 'Path')),
      fs.realpathSync(path.join(root, 'fixture-acp'))
    );
    const api = await ext.activate();
    const { globalState, workspaceState, globalStorageUri } = api.context;
    assert.ok(
      fs.realpathSync(path.join(root, 'profile')) ===
        fs.realpathSync(globalStorageUri.fsPath.split(path.sep + 'User' + path.sep)[0])
    );
    const row = {
      id: 'acp:fixture:legacy',
      sid: 'stored',
      provider,
      cwd,
      model: 'one',
      name: 'Synthetic chat',
      updatedAt: 1
    };
    await globalState.update('vichat.acp.v1', [row]);
    await workspaceState.update('vichat.last', row.id);
    const expected = provider === 'cursor' ? 'ask' : 'plan';
    const mode = require(path.join(ext.extensionPath, 'project-mode')).modeMemory(globalState, () => true);
    const key = mode.key({ remote: provider, cwd });
    const high = provider === 'cursor' ? 'agent' : 'auto';
    await globalState.update(key, high);
    // A background window can register the view before its container is visible.
    const deadline = Date.now() + 30000;
    let nextReveal = 0;
    while (!api.current || api.current.picking) {
      if (Date.now() > deadline) {
        const stage = api.current ? 'connect to the fixture' : 'open the chat view';
        throw Error(provider + ' did not ' + stage + ' (panel visible: ' + !!api.panel?.visible + ')');
      }
      if (!api.current && Date.now() >= nextReveal) {
        await v.commands.executeCommand('vichat.chat.focus', { preserveFocus: true });
        nextReveal = Date.now() + 1500;
      }
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    const chat = api.current;
    assert.equal(chat.id, row.id);
    assert.equal(chat.sid, row.sid);
    assert.equal(chat.remote, provider);
    assert.ok(chat.connected, chat.writerMessage);
    assert.equal(chat.restrictedMode, expected);
    assert.equal(chat.entries.length, 1);
    assert.equal(chat.entries[0].text, 'Earlier reply');
    assert.equal(chat.pending, undefined);
    assert.equal(globalState.get(key), high);
    assert.ok(!fs.existsSync(path.join(root, 'prompt-received')));
    const pair = process.env.VICHAT_TEST_PAIR;
    if (pair) {
      fs.writeFileSync(path.join(pair, provider), String(process.pid), { flag: 'wx' });
      const other = path.join(pair, provider === 'cursor' ? 'antigravity' : 'cursor');
      const limit = Date.now() + 35000;
      while (!fs.existsSync(other)) {
        if (Date.now() > limit) throw Error('Second test window did not open');
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      assert.notEqual(fs.readFileSync(other, 'utf8'), String(process.pid));
    }
    await chat.send(pair ? 'paired/' + provider : 'hello');
    assert.equal(chat.entries.at(-1).text, pair ? 'paired/' + provider : 'First second');
    assert.equal(fs.readFileSync(path.join(root, 'prompt-received'), 'utf8'), '1');
    assert.deepEqual(globalState.get('vichat.acp.v1'), [row]);
    const { createIndex } = require(path.join(ext.extensionPath, 'src/sessions/index-store'));
    const records = createIndex(globalStorageUri.fsPath, globalState, assert.fail).list();
    assert.equal(records.length, 1);
    assert.equal(records[0].id, row.id);
    assert.equal(records[0].restrictedMode, expected);
    assert.ok(records[0].updatedAt > 1);
    fs.writeFileSync(
      path.join(root, 'passed'),
      v.version +
        ' ' +
        provider +
        ' restored in ' +
        expected +
        ' mode, no replay, legacy retained, one explicit turn saved.'
    );
  } catch (e) {
    console.error('Test failed', e.stack);
    throw e;
  }
};
