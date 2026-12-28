'use strict';
const { mock } = require('node:test');
const child = require('node:child_process');
const assert = require('node:assert/strict');
const path = require('node:path');
const { offlineEnv } = require('./offline-env.cjs');

// Windows cannot spawn a script via its shebang. Only the fixture launch changes.
// The transport still communicates over pipes with a real, independent process.
function loadTransport(provider) {
  const codex = provider === 'codex';
  const moduleId = codex ? '../../codex' : '../../acp';
  const spawn = child.spawn;
  const launch = mock.method(child, 'spawn', (file, args, options) => {
    assert.equal(path.basename(file), codex ? 'fake cli' : 'test cli');
    assert.deepEqual(args, codex ? ['app-server', '--listen', 'stdio://'] : ['acp']);
    const dir = path.dirname(file);
    const isolated = { ...options, cwd: dir, shell: false, env: offlineEnv(dir) };
    return process.platform === 'win32' || process.env.VICHAT_TEST_NODE_FIXTURES === '1'
      ? spawn(process.execPath, [file, ...args], isolated)
      : spawn(file, args, isolated);
  });
  try {
    return require(moduleId);
  } finally {
    launch.mock.restore();
  }
}

module.exports = { loadTransport };
