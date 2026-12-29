'use strict';
const { testCredentials } = require('./test-credentials.cjs');
// Launch a temporary Extension Development Host. The fixture never contacts an AI service.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { stage } = require('./package.cjs');

const variant = process.argv[2];
const bridge = process.argv[3]?.startsWith('--bridge=') && process.argv[3].slice(9);
const restricted = process.argv[3] === '--restricted';
const restore = bridge || restricted ? undefined : process.argv[3]?.replace(/^--restore=/,'');
if (restore && !['cursor','antigravity'].includes(restore)) throw Error('Unknown restore test provider.');
const insiders = variant === 'insiders';
if (!['stable', 'insiders'].includes(variant)) throw Error('Choose stable or insiders.');
if (process.platform === 'win32') throw Error('The offline CLI fixture requires a POSIX host.');
const base = process.platform === 'darwin' && Buffer.byteLength(os.tmpdir()) > 68 ? '/tmp' : os.tmpdir();
const root = fs.mkdtempSync(path.join(base,'vi-'));
const at = (...parts) => path.join(root,...parts);
// Electron helpers may finish writing logs just after the application exits.
// Allow bounded retries for transient directory errors. Never suppress a final failure.
const cleanup = dir => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
try {
  for (const dir of ['profile/User','extensions','project/.vscode','extension','home']) {
    fs.mkdirSync(at(dir), {recursive:true});
  }
  const installed = process.env.VICHAT_TEST_INSTALLED;
  const phases = bridge ? ['export', 'import', 'reload', 'rollback', 'return'] : [''];
  for (const phase of phases) run(phase);
  function run(phase) {
    fs.rmSync(at('passed'), { force: true });
    cleanup(at('extension'));
    fs.mkdirSync(at('extension'));
    const legacy = phase === 'export' || phase === 'rollback';
    const build = legacy ? require(path.resolve(bridge, 'scripts/package.cjs')).stage : stage;
    const current = !legacy && installed;
    if (current) fs.cpSync(current,at('extension'),{recursive:true});
    const manifest = current ? JSON.parse(fs.readFileSync(at('extension/package.json'),'utf8')) : build(variant,at('extension'));
    if (!!manifest.enabledApiProposals !== insiders) throw Error('Unexpected API variant.');
    const id = manifest.publisher + '.' + manifest.name;
    if (legacy && (id !== 'localreview.codex-keys' || manifest.version !== '0.42.0')) throw Error('Expected the 0.42.0 bridge.');
    if (phase) {
      // Test mode uses an in-memory Memento. A development entry point in the
      // disposable copy exercises VS Code's real profile across restarts.
      fs.copyFileSync(path.join(__dirname, '../test/migration-host.cjs'), at('extension/migration.cjs'));
      fs.writeFileSync(at('extension/package.json'), JSON.stringify({
        ...manifest, main: './migration.cjs', activationEvents: ['*']
      }));
    }
    const bin = at('codex');
    fs.copyFileSync(path.join(__dirname,'../test/fixtures/server.cjs'),bin);
    fs.chmodSync(bin,0o700);
    const acp = at('fixture-acp');
    fs.copyFileSync(path.join(__dirname,'../test/fixtures/acp.cjs'),acp);
    fs.chmodSync(acp,0o700);
    fs.writeFileSync(at('project','sample.js'),'const sample = 1;\n');
    fs.writeFileSync(at('project/.vscode/settings.json'), JSON.stringify({
      'vichat.defaultAccess':'full','vichat.inlineAccess':'full','vichat.confirmFullAccess':false
    }));
    fs.writeFileSync(at('profile/User/settings.json'), JSON.stringify({
      'typescript.disableAutomaticTypeAcquisition':true,
      ...(!insiders?{'vichat.inlineComposer':false}:{}),
      'security.workspace.trust.startupPrompt':'never','vichat.openOnStartup':false, 'vichat.codexPath':bin,
      'vichat.antigravityPath':acp, 'vichat.cursorPath':acp,
      'telemetry.telemetryLevel':'off','update.mode':'none','extensions.autoUpdate':false,
      'workbench.startupEditor':'none','chat.disableAIFeatures':true,'git.enabled':false,'extensions.autoCheckUpdates':false
    }));
    const app = insiders ? 'Visual Studio Code - Insiders' : 'Visual Studio Code';
    const mac = '/Applications/'+app+'.app/Contents/MacOS/'+(insiders?'Code - Insiders':'Code');
    const executable = process.env.VICHAT_TEST_EXECUTABLE || (process.platform==='darwin' && fs.existsSync(mac) ? mac : '');
    const direct = Boolean(executable);
    const locale = process.env.VICHAT_TEST_ZH_PACK ? 'zh-cn' : 'en';
    if (locale === 'zh-cn') fs.copyFileSync(process.env.VICHAT_TEST_ZH_PACK,at('profile','languagepacks.json'));
    const args = [
      '--disable-telemetry', '--disable-background-networking', '--disable-component-update',
      '--locale='+locale, '--disable-gpu', '--disable-crash-reporter',
      ...(process.platform==='linux'&&process.env.GITHUB_ACTIONS==='true'?['--no-sandbox','--disable-dev-shm-usage']:[]),
      // Both extension hosts must keep rendering while the other window is active.
      ...(restore ? ['--disable-renderer-backgrounding', '--disable-background-timer-throttling',
        '--disable-backgrounding-occluded-windows'] : []),
      ...(direct?[]:['--wait']), '--verbose',
      '--user-data-dir='+at('profile'),'--extensions-dir='+at('extensions'),
      ...testCredentials(),
      '--disable-extension=vscode.github',
      '--disable-extension=vscode.git','--disable-extension=github.copilot-chat',
      '--disable-extensions','--disable-updates','--skip-welcome','--skip-release-notes',
      ...(restricted ? [] : ['--disable-workspace-trust']),'--extensionDevelopmentPath='+at('extension'),
      ...(phase ? [] : ['--extensionTestsPath='+path.join(__dirname, restricted ? '../test/restricted-host.cjs' :
        restore ? '../test/restore-host.cjs' : '../test/host.cjs')]),
      ...(insiders ? ['--enable-proposed-api='+id] : []), at('project')
    ];
    // Only the GUI session, test fixtures and a disposable home reach the host.
    const environment = Object.fromEntries([
      'DISPLAY','XAUTHORITY','WAYLAND_DISPLAY','XDG_RUNTIME_DIR','DBUS_SESSION_BUS_ADDRESS',
      'LANG','LC_ALL','TMPDIR','VICHAT_TEST_PAIR','GITHUB_ACTIONS'
    ].filter(key=>process.env[key]).map(key=>[key,process.env[key]]));
    Object.assign(environment,{
      HOME:at('home'),USERPROFILE:at('home'),CODEX_HOME:at('home'),XDG_CONFIG_HOME:at('home'),
      VICHAT_MIGRATION:phase, VICHAT_EXPECTED_ID:id, VICHAT_EXPECTED_VERSION:manifest.version,VICHAT_TEST_LOCALE:locale,VICHAT_RESTORE_FIXTURE:restore||'',
      PATH:[root,path.dirname(process.execPath),'/usr/bin','/bin','/usr/sbin','/sbin'].join(path.delimiter)
    });
    if (phase) console.log('Testing migration: ' + phase);
    const result = spawnSync(direct?executable:(insiders?'code-insiders':'code'), args, {
      env:environment,
      // A hung Electron process can ignore SIGTERM and outlive the parent test.
      encoding:'utf8',maxBuffer:16*1024*1024,timeout:90000,killSignal:'SIGKILL'
    });
    if (phase && fs.existsSync(at('failed'))) throw Error(fs.readFileSync(at('failed'), 'utf8'));
    if (result.error?.code === 'ETIMEDOUT' && fs.existsSync(at('passed'))) {
      throw Error('Extension assertions passed but the disposable VS Code process failed to exit in 90 seconds.');
    }
    if (result.error) throw result.error;
    if (result.status !== 0 || !fs.existsSync(at('passed'))) {
      const messages=(result.stdout+'\n'+result.stderr).split('\n').filter(line =>
        /^Error:|Test failed|AssertionError|host.cjs:|EINVAL|Timed out waiting|Cannot find module/.test(line)
      ).filter(line=>line.length<600).slice(-10);
      throw Error('Extension host check failed.\n'+messages.join('\n')+'\nExit '+result.status);
    }
    console.log(fs.readFileSync(at('passed'),'utf8'));
  }
} finally {
  cleanup(root);
}
