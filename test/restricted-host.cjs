'use strict';
const v = require('vscode');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const pkg = require('../package.json');

exports.run = async () => {
  try {
    const root = path.dirname(v.workspace.workspaceFolders[0].uri.fsPath);
    const ext = v.extensions.getExtension(pkg.publisher + '.' + pkg.name);
    assert.equal(fs.realpathSync(ext.extensionPath), fs.realpathSync(path.join(root, 'extension')));
    assert.equal(v.workspace.isTrusted, false, 'Expected Restricted Mode');
    const api = await ext.activate();
    assert.equal(typeof api.extendMarkdownIt, 'function');
    assert.equal(api.client, undefined);
    assert.equal(api.context, undefined);
    const commands = await v.commands.getCommands(true);
    for (const name of ['vichat.exportBackup', 'vichat.importBackup', 'codexKeys.focus', 'vichat.explain']) {
      assert.ok(!commands.includes(name), name + ' must not activate in Restricted Mode');
    }
    assert.ok(!fs.existsSync(path.join(root, 'prompt-received')));
    fs.writeFileSync(path.join(root, 'passed'), 'Restricted Mode activated the reader without chat or backup commands.');
  } catch (error) {
    console.error('Test failed', error.stack);
    throw error;
  }
};
