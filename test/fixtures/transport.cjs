'use strict';
const { mock } = require('node:test');
const child = require('node:child_process');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
const path = require('node:path');
const { offlineEnv } = require('./offline-env.cjs');

const processes = new Map();

// Windows holds the working directory open until all fixture processes exit.
function cleanUpTransport(t, dir, client) {
  const children = new Set();
  processes.set(dir, children);
  t.after(async () => {
    processes.delete(dir);
    const closed = [...children].map(proc => new Promise(resolve => proc.once('close', resolve)));
    let forced = false;
    const deadline = setTimeout(() => {
      forced = true;
      for (const proc of children) proc.kill('SIGKILL');
    }, 5000);
    try {
      client.close();
    } finally {
      await Promise.all(closed);
      clearTimeout(deadline);
      await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 });
    }
    assert.equal(forced, false, 'Fixture process did not stop after closing the client');
  });
}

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
    const children = processes.get(dir);
    assert.ok(children, 'Missing fixture cleanup');
    const proc = process.platform === 'win32' || process.env.VICHAT_TEST_NODE_FIXTURES === '1'
      ? spawn(process.execPath, [file, ...args], isolated)
      : spawn(file, args, isolated);
    children.add(proc);
    proc.once('close', () => children.delete(proc));
    return proc;
  });
  try {
    return require(moduleId);
  } finally {
    launch.mock.restore();
  }
}

module.exports = { loadTransport, cleanUpTransport };
