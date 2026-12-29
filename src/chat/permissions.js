'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const { viText } = require('../../localization');

function remotePermissions({ workspace, window }, modeMemory, state) {
  async function confirmCursorTrust(s, reported, inlineActive) {
    const cwd = s.cwd,
      view = state.panel,
      token = state.serial;
    const active = () =>
      !state.closed &&
      s.remote === 'cursor' &&
      s.cwd === cwd &&
      workspace.isTrusted &&
      (inlineActive
        ? inlineActive()
        : s === state.current && view === state.panel && view?.visible && state.serial === token);
    if (!active() || !path.isAbsolute(cwd)) return;
    const real = fs.realpathSync.native(cwd);
    if (reported !== cwd && reported !== real)
      throw Error(viText('Cursor reported a different directory. Connection cancelled.'));
    const target = fs.statSync(real);
    const action = viText('Trust and continue');
    const yes = await window.showWarningMessage(
      viText('Allow Cursor to trust this folder?'),
      {
        modal: true,
        detail:
          real +
          viText(
            '\n\nCursor may read project configuration and run tools in this folder. Continue only if you trust its contents. Cursor controls command approval.'
          )
      },
      action
    );
    if (yes !== action || !active() || fs.realpathSync.native(cwd) !== real) return;
    const now = fs.statSync(real);
    if (now.isDirectory() && now.dev === target.dev && now.ino === target.ino) return real;
  }
  async function approveRemote(s, p) {
    if (!workspace.isTrusted || state.closed || s !== state.current || !state.panel?.visible) return false;
    if (!Array.isArray(p?.options)) return false;
    const cwd = s.cwd;
    const modeKey = s.modeKey;
    const call = p.toolCall,
      detail = [call?.title, JSON.stringify(call?.rawInput || {})].filter(Boolean).join('\n');
    if (typeof call?.title !== 'string' || !call.title.trim() || detail.length > 5000) return false;
    const actions = new Map(),
      token = state.serial,
      view = state.panel;
    const once = p.options.find((x) => x?.kind === 'allow_once');
    const always = p.options.filter((x) => x?.kind === 'allow_always');
    if (once) actions.set(viText('Allow this time'), 'allow_once');
    // Only the CLI can define a reusable allow-list rule. Do not infer one from tool text.
    const persistent =
      always.length === 1 &&
      typeof always[0].name === 'string' && always[0].name.trim() &&
      workspace.isTrusted === true &&
      s.modeKey &&
      modeMemory.key(s) === s.modeKey;
    if (persistent) actions.set(viText('Always allow (CLI rule)'), 'allow_always');
    if (!actions.size) return false;
    const scope = persistent
      ? '\n\n' +
        always[0].name +
        viText(' — Scope is defined by the ') +
        s.agentName +
        viText(
          ' CLI and may include similar commands, paths or other projects. Forgetting a project mode does not remove this rule.'
        )
      : '';
    const yes = await window.showWarningMessage(
      s.agentName + viText(' requests tool access'),
      { modal: true, detail: s.cwd + '\n' +
        viText('The CLI paused this tool call. Allow once approves only this action. Cancel denies it.') +
        '\n\n' + detail + scope },
      ...actions.keys()
    );
    if (
      !workspace.isTrusted ||
      s.cwd !== cwd ||
      s.modeKey !== modeKey ||
      state.closed ||
      state.current !== s ||
      token !== state.serial ||
      view !== state.panel ||
      !state.panel?.visible ||
      (s.modeKey && modeMemory.key(s) !== s.modeKey)
    )
      return false;
    return actions.get(yes) || false;
  }
  return { confirmCursorTrust, approveRemote };
}
module.exports = { remotePermissions };
