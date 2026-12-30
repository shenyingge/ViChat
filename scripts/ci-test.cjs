'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const os = require('node:os');
const { offlineEnv } = require('../test/fixtures/offline-env.cjs');
const root = path.resolve(__dirname, '..');
const reports = path.join(root, 'reports');
fs.mkdirSync(reports, { recursive: true });
const coverage = process.argv.includes('--coverage');
const stress = process.argv.includes('--stress');
const files = fs
  .readdirSync(path.join(root, 'test'))
  .filter((name) => name.endsWith('.test.cjs'))
  .sort();
if (!files.length) throw Error('No test suites discovered');
const mockOnly = process.argv.includes('--mock');
const load = process.argv.includes('--load');
const mocks = ['mock-chat.test.cjs', 'mock-transport.test.cjs'];
const suites = mockOnly
  ? mocks
  : stress
    ? ['sessions.test.cjs', 'code-thread.test.cjs', 'providers.test.cjs', 'acp.test.cjs', 'transport.test.cjs', 'conversation.test.cjs', ...mocks]
    : files;
for (const suite of mocks) if (!files.includes(suite)) throw Error('Missing suite: ' + suite);
for (let run = 1; run <= (stress ? 10 : 1); run++) {
  const label = mockOnly
    ? load
      ? 'mock-load'
      : 'mock'
    : stress
      ? 'stress-' + run
      : coverage
        ? 'coverage'
        : 'unit';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vichat-ci-'));
  const env = { ...offlineEnv(dir), VICHAT_MOCK_LOAD: load ? '1' : '0' };
  if (process.env.VICHAT_TEST_NODE_FIXTURES === '1') env.VICHAT_TEST_NODE_FIXTURES = '1';
  let result;
  try {
    result = spawnSync(
      process.execPath,
      [
        '--test',
        '--test-reporter=spec',
        '--test-reporter-destination=stdout',
        ...(!coverage
          ? ['--test-reporter=junit', '--test-reporter-destination=reports/' + label + '.xml']
          : []),
        ...(coverage
          ? [
              '--experimental-test-coverage',
              '--test-coverage-include=*.js',
              '--test-coverage-include=src/**/*.js',
              '--test-coverage-lines=75',
              '--test-coverage-branches=65',
              '--test-coverage-functions=65',
              '--test-reporter=lcov',
              '--test-reporter-destination=reports/coverage.info'
            ]
          : []),
        ...suites.map((name) => path.join('test', name))
      ],
      { cwd: root, env, encoding: 'utf8', timeout: 180000, maxBuffer: 8 * 1024 * 1024 }
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
  const log = (result.stdout || '') + (result.stderr || '');
  fs.writeFileSync(path.join(reports, label + '.txt'), log);
  if (result.error) {
    process.stderr.write(log);
    throw result.error;
  }
  if (!stress || result.status !== 0) process.stdout.write(log);
  if (result.status !== 0) throw Error(label + ' failed');
  if (!coverage && !/<testcase\b/.test(fs.readFileSync(path.join(reports, label + '.xml'), 'utf8')))
    throw Error('Empty test report');
  if (stress) console.log('Completed ' + label + ' of 10');
}
