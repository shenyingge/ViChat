'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { downloadAndUnzipVSCode, resolveCliPathFromVSCodeExecutablePath } = require('@vscode/test-electron');
const pkg = require('../package.json');
const repo = path.join(__dirname, '..');
const variant = process.argv[2];
const options = process.argv.slice(3);
const id = (pkg.publisher + '.' + pkg.name).toLowerCase();
const inside = variant === 'insiders';
const previous = options.find((arg) => arg.startsWith('--previous='))?.slice(11);
const bridge = options.find(arg => arg.startsWith('--bridge='))?.slice(9);
const reports = path.join(repo, 'reports');
const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('VSCODE_') && !key.startsWith('ELECTRON_'))
);
const windows = process.platform === 'win32';

async function downloadEditor(version) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await downloadAndUnzipVSCode({ version });
    } catch (error) {
      if (attempt === 3) throw error;
      console.warn('VS Code download failed on attempt ' + attempt + ': ' + (error.message || String(error)));
      await new Promise(resolve => setTimeout(resolve, 3000 * attempt));
    }
  }
}

async function main() {
  assert.ok(['stable', 'insiders'].includes(variant), 'Choose stable or insiders.');
  for (const arg of options)
    assert.ok(
      ['--minimum', '--local', '--install-only', '--zh'].includes(arg) || arg.startsWith('--previous=') || arg.startsWith('--bridge='),
      'Unexpected desktop option'
    );
  const minimum = options.includes('--minimum');
  assert.ok(
    !minimum || (!inside && !options.includes('--local')),
    'Minimum requires a downloaded stable build.'
  );
  assert.ok(!windows || options.includes('--install-only'), 'Use --install-only on Windows.');
  const archive = path.join(repo, 'dist', 'ViChat-' + pkg.version + '-' + variant + '.vsix');
  assert.ok(fs.existsSync(archive), 'Build the packages first.');
  const version = minimum ? pkg.engines.vscode.replace(/^\^/, '') : variant;
  const exe = options.includes('--local')
    ? process.env.VICHAT_TEST_EXECUTABLE ||
      '/Applications/Visual Studio Code' +
        (inside ? ' - Insiders' : '') +
        '.app/Contents/MacOS/Code' +
        (inside ? ' - Insiders' : '')
    : await downloadEditor(version);
  assert.ok(path.isAbsolute(exe) && fs.existsSync(exe), 'Missing VS Code executable.');
  const temp = process.platform === 'darwin' ? '/tmp' : os.tmpdir();
  const root = fs.realpathSync(fs.mkdtempSync(path.join(temp, 'vi-install-')));
  fs.mkdirSync(reports, { recursive: true });
  const report = path.join(reports, 'desktop-' + variant + '.txt');
  const note = (line) => {
    console.log(line);
    fs.appendFileSync(report, line + '\n');
  };
  const profile = path.join(root, 'profile'),
    extensions = path.join(root, 'extensions');
  const script = windows ? require('./windows-cli.cjs').windowsCliScript(exe) : undefined;
  const cli = (...args) => {
    const command = windows ? exe : resolveCliPathFromVSCodeExecutablePath(exe);
    return execFileSync(
      command,
      [...(windows ? [script] : []), '--user-data-dir=' + profile, '--extensions-dir=' + extensions, ...args],
      {
        env: windows ? { ...env, ELECTRON_RUN_AS_NODE: '1' } : env,
        encoding: 'utf8',
        timeout: 90000,
        windowsHide: true
      }
    ).trim();
  };
  function install(file, expected) {
    cli('--install-extension', file, '--force');
    const installed = cli('--list-extensions', '--show-versions')
      .split(/\r?\n/)
      .find((line) => line.toLowerCase().startsWith(id + '@'));
    assert.ok(installed, 'Extension was not installed.');
    const actual = installed.split('@')[1];
    assert.match(actual, /^\d+\.\d+\.\d+$/);
    if (expected) assert.equal(actual, expected);
    const dir = path.join(extensions, id + '-' + actual);
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    assert.equal(manifest.version, actual);
    assert.deepEqual(manifest.enabledApiProposals, inside ? ['editorInsets'] : undefined);
    if (expected === pkg.version) {
      for (const name of [
        'main.js',
        'src/chat/controller.js',
        'src/sessions/index-store.js',
        'l10n/ui.zh-cn.json'
      ]) {
        assert.deepEqual(fs.readFileSync(path.join(dir, name)), fs.readFileSync(path.join(repo, name)), name);
      }
    }
    note('Verified ' + id + '@' + actual + ' (' + variant + ')');
    return { dir, actual };
  }
  try {
    fs.mkdirSync(extensions);
    note('VS Code ' + cli('--version').split(/\r?\n/)[0]);
    let prior;
    if (previous) {
      const file = path.resolve(previous);
      assert.ok(fs.existsSync(file) && file.endsWith('.vsix'));
      prior = install(file);
      assert.notEqual(prior.actual, pkg.version, 'Expected a different baseline version.');
    }
    let current = install(archive, pkg.version);
    if (prior) {
      install(path.resolve(previous), prior.actual);
      current = install(archive, pkg.version);
    }
    if (options.includes('--install-only')) return;
    require('./installed-ui.cjs').installedUI({ root, exe, cli, installed:current.dir });
    note('Ordinary VSIX install passed without API flags: inline replies, follow-up, history and optional panel.');
    if (inside) {
      require('./installed-ui.cjs').installedUI({ root, exe, cli, installed:current.dir, original:true });
      note('Insiders VSIX with argv.json passed: original composer, answer, follow-up, history and first-line selection.');
    }
    function run(restore, pack, migrate = false, restricted = false) {
      const args = [
        path.join(repo, 'scripts/smoke.cjs'),
        variant,
        ...(restricted ? ['--restricted'] : migrate ? ['--bridge=' + path.resolve(bridge)] : restore ? ['--restore=' + restore] : [])
      ];
      note(
        execFileSync(process.execPath, args, {
          encoding: 'utf8',
          timeout: migrate ? 490000 : 110000,
          env: {
            ...env,
            VICHAT_TEST_INSTALLED: current.dir,
            VICHAT_TEST_EXECUTABLE: exe,
            VICHAT_TEST_ZH_PACK: pack || ''
          }
        }).trim()
      );
    }
    run();
    if (!minimum) run(null, null, false, true);
    if (bridge) run(null, null, true);
    const pair = fs.mkdtempSync(path.join(root, 'windows-'));
    const exec = require('node:util').promisify(require('node:child_process').execFile);
    const windowsResult = await Promise.allSettled(
      ['antigravity', 'cursor'].map((provider) =>
        exec(process.execPath, [path.join(repo, 'scripts/smoke.cjs'), variant, '--restore=' + provider], {
          timeout: 110000,
          env: {
            ...env,
            VICHAT_TEST_PAIR: pair,
            VICHAT_TEST_INSTALLED: current.dir,
            VICHAT_TEST_EXECUTABLE: exe
          }
        })
      )
    );
    for (const result of windowsResult) {
      if (result.status === 'rejected') throw result.reason;
      note(result.value.stdout.trim());
    }
    note('Two simultaneous extension hosts verified distinct replies.');
    if (options.includes('--zh')) {
      let pack = env.VICHAT_TEST_ZH_PACK;
      if (!pack) {
        const { languageDescriptor, languagePack } = require('./language-pack.cjs');
        cli('--install-extension', languagePack, '--force');
        pack = languageDescriptor(extensions, profile);
      }
      assert.ok(fs.existsSync(pack), 'Chinese language pack missing.');
      run(null, pack);
    }
  } catch (error) {
    fs.appendFileSync(report, 'Failed: ' + error.message.replaceAll(root, '[profile]') + '\n');
    throw error;
  } finally {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
  }
}
main().catch((error) => {
  console.error(error.stack || String(error));
  process.exitCode = 1;
});
