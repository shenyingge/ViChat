'use strict';
const { testCredentials, hostedDisplayArgs } = require('./test-credentials.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

function installedUI({ root, exe, cli, installed, original = false }) {
  root = fs.realpathSync(root);
  const at = (...parts) => path.join(root, ...parts);
  const profile = original ? 'original-profile' : 'profile';
  for (const marker of ['passed','failed','events']) fs.rmSync(at(marker), { force:true });
  for (const dir of ['probe', 'project', 'home', profile + '/User']) fs.mkdirSync(at(dir), { recursive:true });
  fs.copyFileSync(path.join(__dirname, '../test/installed-ui.cjs'), at('probe/check.cjs'));
  fs.writeFileSync(at('probe/package.json'), JSON.stringify({
    name: 'vichat-install-check', publisher: 'localtest', version: '0.0.1', license: 'MIT',
    engines: { vscode: '^1.120.0' }, main: './check.cjs', activationEvents: ['onStartupFinished']
  }));
  execFileSync(process.execPath, [require.resolve('@vscode/vsce/vsce'), 'package', '--no-dependencies',
    '--allow-missing-repository', '--skip-license', '--out', at('check.vsix')], { cwd:at('probe'), stdio:'pipe' });
  cli('--install-extension', at('check.vsix'), '--force');
  fs.copyFileSync(path.join(__dirname, '../test/fixtures/server.cjs'), at('codex'));
  fs.chmodSync(at('codex'), 0o700);
  fs.writeFileSync(at('project/sample.txt'), 'const sample = 1;\nconst other = 2;\n');
  fs.writeFileSync(at(profile, 'User/settings.json'), JSON.stringify({
    'typescript.disableAutomaticTypeAcquisition':true,
    'vichat.codexPath':at('codex'), 'telemetry.telemetryLevel':'off',
    'update.mode':'none', 'extensions.autoUpdate':false, 'extensions.autoCheckUpdates':false,
    'workbench.startupEditor':'none', 'chat.disableAIFeatures':true, 'git.enabled':false
  }));
  const env = Object.fromEntries(['DISPLAY','XAUTHORITY','WAYLAND_DISPLAY','XDG_RUNTIME_DIR',
    'DBUS_SESSION_BUS_ADDRESS','LANG','LC_ALL','TMPDIR'].filter(k => process.env[k]).map(k => [k,process.env[k]]));
  Object.assign(env,{ HOME:at('home'), USERPROFILE:at('home'), VICHAT_INSTALL_PROBE:root,
    VICHAT_TEST_INSTALLED:installed, PATH:[root,path.dirname(process.execPath),'/usr/bin','/bin'].join(path.delimiter) });
  if (original) {
    fs.mkdirSync(at('home/.vscode-insiders'), { recursive:true });
    fs.writeFileSync(at('home/.vscode-insiders/argv.json'), JSON.stringify({
      'enable-proposed-api':['shenyingge.vichat']
    }));
    env.VICHAT_TEST_ORIGINAL = '1';
  }
  const result = spawnSync(exe, ['--user-data-dir='+at(profile), '--extensions-dir='+at('extensions'),
    ...testCredentials(), ...hostedDisplayArgs(),
    '--disable-workspace-trust','--disable-updates','--skip-welcome','--skip-release-notes','--new-window',
    '--disable-extension=vscode.git','--disable-extension=github.copilot-chat','--disable-extension=vscode.github',
    at('project')],
  {env,timeout:90000,killSignal:'SIGKILL',encoding:'utf8'});
  if (fs.existsSync(at('failed'))) throw Error(fs.readFileSync(at('failed'),'utf8') +
    (fs.existsSync(at('events')) ? '\n' + fs.readFileSync(at('events'),'utf8') : ''));
  if (result.error) throw Error(result.error.message + (fs.existsSync(at('events')) ? '\n' + fs.readFileSync(at('events'),'utf8') : ''));
  if (result.status !== 0 || !fs.existsSync(at('passed'))) throw Error('Installed panel check failed: '+result.stderr.slice(-500));
}
module.exports = { installedUI };
