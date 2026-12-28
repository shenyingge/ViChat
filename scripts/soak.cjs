'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { offlineEnv } = require('../test/fixtures/offline-env.cjs');
const seconds = Number(process.argv[2] ?? 60);
if (!Number.isInteger(seconds) || seconds < 10 || seconds > 28800)
  throw Error('Choose a duration of 10 to 28800 seconds');
const root = path.resolve(__dirname, '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vichat-soak-'));
const report = path.join(root, 'reports', 'soak.json');
try {
  fs.mkdirSync(path.dirname(report), { recursive: true });
  fs.rmSync(report, { force: true });
  const result = spawnSync(process.execPath, ['--expose-gc', 'test/soak.cjs', String(seconds)], {
    cwd: root,
    env: offlineEnv(home),
    stdio: 'inherit',
    timeout: (seconds + 90) * 1000
  });
  if (result.error) throw result.error;
  if (result.status !== 0 || !fs.existsSync(report)) throw Error('Offline soak failed');
} finally {
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 });
}
