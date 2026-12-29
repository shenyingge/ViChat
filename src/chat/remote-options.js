'use strict';
const { viText } = require('../../localization');

async function changeOptions(s, m, { state, window, modeMemory, draw }) {
  if (m.type === 'rememberCliMode' || m.type === 'forgetCliMode') {
    if (
      !state.panel.visible ||
      s.pending ||
      s.picking ||
      !s.connected ||
      s.link.closed ||
      !s.modeKey ||
      s.modeKey !== modeMemory.key(s)
    )
      return;
    const mode = s.cliOptions.find((x) => x.category === 'mode');
    if (!mode) return;
    if (m.type === 'forgetCliMode') {
      await modeMemory.write(s, undefined);
      draw(s);
      return;
    }
    const item = mode.options.find((x) => x.value === m.value && x.value === mode.currentValue);
    if (!item) return;
    const token = state.serial,
      action = viText('Remember for this project');
    s.picking = true;
    draw(s);
    try {
      const yes = await window.showWarningMessage(
        viText('Use {0} as the default {1} mode for this project?', item.name, s.agentName),
        {
          modal: true,
          detail:
            s.cwd +
            viText(
              '\nNew and reconnected chats will restore this mode. Existing restricted chats keep their previous mode.\n'
            ) +
            (item.description || '')
        },
        action
      );
      if (
        yes === action &&
        !state.closed &&
        token === state.serial &&
        s === state.current &&
        state.panel?.visible &&
        !s.pending &&
        !s.link.closed &&
        s.cliOptions.find((x) => x.category === 'mode')?.currentValue === m.value
      )
        await modeMemory.write(s, m.value);
    } finally {
      s.picking = false;
      draw(s);
    }
    return;
  }
  if (m.type === 'model' || m.type === 'cliOption') {
    if (!state.panel.visible || s.picking || !s.connected || s.link.closed) return;
    if (s.pending) {
      // ACP options mutate a live session. Wait for the prompt to finish.
      if (m.type === 'model') {
        if (!s.models?.some((x) => x.id === m.value)) return;
        if (m.value !== (s.pending.nextModel || s.model)) s.pending.nextOptions = undefined;
        s.pending.nextModel = m.value === s.model ? undefined : m.value;
      } else {
        const option = s.cliOptions?.find((x) => x.id === m.configId && x.category !== 'mode');
        if (!option?.options.some((x) => x.value === m.value)) return;
        const next = (s.pending.nextOptions ??= new Map());
        if (option.currentValue === m.value) next.delete(option.id);
        else next.set(option.id, m.value);
      }
      draw(s);
      return;
    }
    const choice = m.type === 'cliOption' ? s.choice(m.configId, m.value) : null;
    if (m.type === 'cliOption' && !choice) return;
    s.picking = true;
    draw(s);
    try {
      let remember = false;
      const changingMode = choice?.category === 'mode';
      if (changingMode && !s.isRestricted(m.value)) {
        const action = viText('Switch once'),
          save = viText('Switch and remember'),
          item = choice.options.find((x) => x.value === m.value);
        const token = state.serial,
          canSave = s.modeKey && modeMemory.key(s) === s.modeKey;
        const detail = {
          agent: viText('Allow tools, file edits and commands. Cursor controls approvals.'),
          'accept-edits': viText('Automatically approve edits within the workspace.'),
          auto: viText('Automatically approve edits and safe commands. Ask before irreversible actions.')
        }[m.value];
        const yes = await window.showWarningMessage(
          viText('Switch {0} to {1} mode now?', s.agentName, item.name),
          {
            modal: true,
            detail:
              s.cwd +
              '\n' +
              (detail ||
                item.description ||
                viText('This mode may allow file changes and command execution.')) +
              (canSave
                ? viText(
                    '\nNew and reconnected chats with this agent in this folder will restore the saved mode.'
                  )
                : '')
          },
          action,
          ...(canSave ? [save] : [])
        );
        remember = canSave && yes === save;
        if (
          (yes !== action && !remember) ||
          state.closed ||
          token !== state.serial ||
          s !== state.current ||
          !state.panel?.visible ||
          s.pending ||
          (s.modeKey && modeMemory.key(s) !== s.modeKey)
        )
          return;
      }
      if (choice) {
        if (s.choice(choice.id, m.value) !== choice) return;
        await s.configure(choice, m.value);
        if (changingMode) {
          if (remember) await modeMemory.write(s, m.value);
          else if (s.isRestricted(m.value) && modeMemory.read(s)) await modeMemory.write(s, m.value);
        }
      } else await s.pick(m.value);
      if (!changingMode && (choice || s.model === m.value)) s.modelMemory?.rememberSelection(s);
    } finally {
      s.picking = false;
      draw(s);
    }
    return;
  }
}
module.exports = { changeOptions };
