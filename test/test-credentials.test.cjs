'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { testCredentials } = require('../scripts/test-credentials.cjs');

test('Disposable workbenches isolate authentication and use the macOS mock keychain only on Darwin', () => {
  for (const platform of ['darwin', 'linux', 'win32']) {
    const args = testCredentials(platform);
    assert.equal(args.includes('--use-mock-keychain'), platform === 'darwin');
    assert.ok(args.includes('--use-inmemory-secretstorage'));
    for (const provider of ['github', 'microsoft']) {
      assert.ok(args.includes('--disable-extension=vscode.' + provider + '-authentication'));
    }
  }
});
