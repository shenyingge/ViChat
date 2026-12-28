'use strict';
const {viText}=require('./localization');

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tools = {
  codex: { name: 'Codex', command: 'codex' },
  cursor: { name: 'Cursor', command: 'cursor-agent' },
  antigravity: { name: 'Antigravity', command: 'agy' }
};
let userSetting = () => '';

function usable(file) {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch { return false; }
}

function resolveCli(provider, configured = '', env = process.env, home = os.homedir()) {
  if (!Object.hasOwn(tools, provider)) throw Error('Unknown CLI provider.');
  const { command, name } = tools[provider];
  const key = 'vichat.' + provider + 'Path';
  if (configured) {
    const file = configured.startsWith('~/') ? path.join(home, configured.slice(2)) : configured;
    if (!path.isAbsolute(file) || !usable(file)) {
      throw Error(viText('Check {0}. Choose an absolute path to an executable file.',key));
    }
    return file;
  }
  const local = path.join(home, '.local', 'bin');
  const search = (env.PATH || '').split(path.delimiter).filter(dir => path.isAbsolute(dir));
  const dirs = provider === 'codex' ? [...search, local] : [local, ...search];
  if (process.platform !== 'win32') dirs.push('/opt/homebrew/bin', '/usr/local/bin');
  for (const dir of new Set(dirs)) {
    const file = path.join(dir, command + (process.platform === 'win32' ? '.exe' : ''));
    if (usable(file)) return file;
  }
  throw Error(viText('{0} CLI not found. Run ViChat: Check Local Tools or set {1}.',name,key));
}

function executable(provider) {
  return resolveCli(provider, userSetting(provider));
}

function environment(file) {
  const dirs = [path.dirname(file), ...(process.env.PATH || '').split(path.delimiter)];
  if (process.platform !== 'win32') dirs.push('/opt/homebrew/bin', '/usr/local/bin');
  return { ...process.env, PATH: [...new Set(dirs.filter(Boolean))].join(path.delimiter) };
}

function register(v, ctx) {
  // An executable path must never come from a repository's settings.
  userSetting = provider => v.workspace.getConfiguration('vichat')
    .inspect(provider + 'Path')?.globalValue || '';
  const command = v.commands.registerCommand('vichat.checkTools', async () => {
    const rows = Object.entries(tools).map(([provider, tool]) => {
      const setting = 'vichat.' + provider + 'Path';
      try {
        return { label: '$(check) ' + tool.name, detail: executable(provider), setting };
      } catch {
        return { label: '$(warning) ' + tool.name, setting,
          detail: userSetting(provider) ? v.l10n.t('Invalid executable path') : v.l10n.t('Executable not found') };
      }
    });
    const choice = await v.window.showQuickPick(rows, {
      title: v.l10n.t('ViChat local tools'),
      placeHolder: v.l10n.t('Select a tool to configure its path. Login is not checked.')
    });
    if (choice) await v.commands.executeCommand('workbench.action.openSettings', '@id:' + choice.setting);
  });
  ctx.subscriptions.push(command);
}
module.exports = { register, resolveCli, executable, environment };
