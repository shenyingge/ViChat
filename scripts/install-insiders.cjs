'use strict';

// Only configure the default desktop Insiders profile after explicit --apply.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const jsonc = require('../vendor/jsonc-parser/parser.js');
const pkg = require('../package.json');
const root = path.resolve(__dirname, '..');
const id = 'shenyingge.vichat';
const grant = 'enable-proposed-api';
const location = 'vichat.codeChatLocation';

function update(text, key) {
  const errors = [];
  const tree = jsonc.parseTree(text, errors, { allowTrailingComma: true, allowEmptyContent: true });
  if (errors.length || (tree && tree.type !== 'object')) throw Error('Invalid JSONC configuration.');
  if (!tree) return update(text + '\n{}\n', key);
  const fields = tree.children.filter(node => node.children[0].value === key);
  if (fields.length > 1) throw Error('Duplicate setting: ' + key);
  const node = fields[0]?.children[1];
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const replace = (offset, length, value) => text.slice(0, offset) + value + text.slice(offset + length);
  if (!node) {
    const value = key === grant ? [id] : 'original';
    const entry = '  ' + JSON.stringify(key) + ': ' + JSON.stringify(value);
    return replace(tree.offset + 1, 0, eol + entry + (tree.children.length ? ',' : '') + eol);
  }
  if (key === location) {
    if (node.type !== 'string') throw Error('Invalid ViChat location.');
    return node.value === 'original' ? text : replace(node.offset, node.length, '"original"');
  }
  if (node.type !== 'array' || node.children.some(item => item.type !== 'string')) {
    throw Error('Expected an array of extension IDs in enable-proposed-api.');
  }
  if (node.children.some(item => item.value.toLowerCase() === id)) return text;
  return replace(node.offset + 1, 0, JSON.stringify(id) + (node.children.length ? ', ' : ''));
}

function paths(home = os.homedir(), platform = process.platform, env = process.env) {
  const base = platform === 'darwin' ? path.join(home, 'Library', 'Application Support') :
    platform === 'win32' ? env.APPDATA : env.XDG_CONFIG_HOME || path.join(home, '.config');
  if (!base || !path.isAbsolute(base)) throw Error('Missing absolute user configuration directory.');
  const data = path.join(base, 'Code - Insiders');
  const vscode = path.join(home, '.vscode-insiders');
  return { data, extensions: path.join(vscode, 'extensions'),
    argv: path.join(vscode, 'argv.json'), settings: path.join(data, 'User', 'settings.json') };
}

function read(file) {
  const info = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!info) return null;
  if (!info.isFile()) throw Error('Expected an ordinary file: ' + file);
  return fs.readFileSync(file, 'utf8');
}

function prepare(file, key) {
  const before = read(file);
  const raw = before ?? '{}\n';
  const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : '';
  const result = update(raw.slice(bom.length), key);
  if (update(result, key) !== result) throw Error('Could not validate ' + key);
  return { file, before, after: bom + result };
}

function write(file, expected, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    if (value !== null) fs.writeFileSync(temp, value, { flag: 'wx', mode: 0o600 });
    if (read(file) !== expected) throw Error('Configuration changed during installation: ' + file);
    if (value === null) fs.unlinkSync(file);
    else fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function configure(changes, backup) {
  const written = [];
  if (!changes.length) return;
  fs.mkdirSync(backup, { recursive: true, mode: 0o700 });
  for (const { file, before } of changes) {
    if (before !== null) fs.writeFileSync(path.join(backup, path.basename(file)), before, { flag:'wx', mode:0o600 });
  }
  console.log('Configuration backup: ' + backup);
  try {
    for (const change of changes) {
      write(change.file, change.before, change.after);
      written.push(change);
    }
  } catch (error) {
    for (const change of written.reverse()) write(change.file, change.after, change.before);
    throw error;
  }
}

function cliFor(profile) {
  const flags = ['--user-data-dir', profile.data, '--extensions-dir', profile.extensions];
  let bin = 'code-insiders';
  const env = {...process.env};
  delete env.VSCODE_IPC_HOOK_CLI;
  if (process.platform === 'darwin') {
    const app = '/Applications/Visual Studio Code - Insiders.app/Contents/Resources/app/bin/code';
    if (fs.existsSync(app)) bin = app;
  }
  if (process.platform === 'win32') {
    const candidates = [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA,'Programs'), process.env.ProgramFiles];
    bin = candidates.filter(Boolean).map(base => path.join(base,'Microsoft VS Code Insiders','Code - Insiders.exe'))
      .find(file => fs.existsSync(file));
    if (!bin) throw Error('Install VS Code Insiders in a standard location first.');
    flags.unshift(require('./windows-cli.cjs').windowsCliScript(bin));
    env.ELECTRON_RUN_AS_NODE = '1';
  }
  return (...args) => execFileSync(bin, [...flags, ...args], {env, encoding:'utf8', timeout:120000}).trim();
}

function packageFile() {
  const file = path.join(root, 'dist', 'ViChat-' + pkg.version + '-insiders.vsix');
  if (pkg.insidersSHA256) {
    const hash = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    if (hash !== pkg.insidersSHA256) throw Error('Insiders VSIX checksum mismatch.');
  } else {
    if (!fs.existsSync(path.join(root,'node_modules','@vscode','vsce'))) {
      throw Error('Run npm ci --ignore-scripts in a fresh source checkout first.');
    }
    require('./package.cjs').build('insiders');
  }
  return file;
}

function install({profile, cli, apply, archive = packageFile}) {
  if (pkg.publisher + '.' + pkg.name !== id || !/^\d+\.\d+\.\d+$/.test(pkg.version)) throw Error('Invalid extension identity.');
  const changes = [prepare(profile.argv, grant), prepare(profile.settings, location)]
    .filter(change => change.before !== change.after);
  console.log('ViChat ' + pkg.version + ' for VS Code Insiders (default profile)');
  for (const change of changes) console.log('Update: ' + change.file);
  if (!apply) return console.log('Preview only. Use --apply to install and configure original cards.');
  const version = cli('--version').split(/\r?\n/)[0];
  if (!/^1\.\d+\.\d+-insider/.test(version) || Number(version.split('.')[1]) < 120) {
    throw Error('Expected VS Code Insiders 1.120 or later in the 1.x series.');
  }
  const list = () => cli('--list-extensions','--show-versions').toLowerCase().split(/\r?\n/);
  const current = list();
  if (current.some(entry => entry.startsWith('localreview.codex-keys@'))) {
    throw Error('Legacy extension found. Follow the migration guide before installing ViChat.');
  }
  const previous = current.find(entry => entry.startsWith(id + '@'))?.split('@')[1];
  if (previous && previous.localeCompare(pkg.version, 'en', { numeric:true }) > 0) throw Error('Refusing to downgrade ViChat.');
  const manifest = path.join(profile.extensions, id + '-' + pkg.version, 'package.json');
  const isOriginal = () => {
    const metadata = JSON.parse(read(manifest) || '{}');
    return metadata.version === pkg.version && metadata.publisher + '.' + metadata.name === id &&
      metadata.enabledApiProposals?.includes('editorInsets') &&
      metadata.contributes?.configuration?.properties?.[location]?.enum?.includes('original');
  };
  if (previous !== pkg.version || !isOriginal()) cli('--install-extension', archive(), '--force');
  if (!list().includes(id + '@' + pkg.version) || !isOriginal()) throw Error('Insiders package verification failed. Configuration was not changed.');
  configure(changes, path.join(profile.data,'ViChat backups', Date.now() + '-' + randomUUID()));
  console.log('Verified ' + id + '@' + pkg.version + ' with original cards. Fully quit and reopen Insiders, then press Ctrl+Shift+A in a trusted file.');
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 1 || args[0] !== '--apply')) throw Error('Usage: node scripts/install-insiders.cjs [--apply]');
    if (process.env.VSCODE_PORTABLE || process.env.SSH_CONNECTION || process.env.WSL_DISTRO_NAME || process.env.VSCODE_AGENT_FOLDER) {
      throw Error('Run on the local desktop using the standard Insiders profile.');
    }
    const profile = paths();
    install({profile,cli:cliFor(profile),apply:args.length===1});
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { paths, prepare, update, configure, install, cliFor };
