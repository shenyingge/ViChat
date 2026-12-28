'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Automatic startup must not launch a CLI in an unrelated or untrusted folder.
function startupSession(id, workspace, list) {
  if (!workspace.isTrusted || typeof id !== 'string' || !id.startsWith('acp:')) return;
  const row = list().find((entry) => entry.id === id);
  if (
    !row ||
    !['antigravity', 'cursor'].includes(row.provider) ||
    typeof row.cwd !== 'string' ||
    !path.isAbsolute(row.cwd)
  )
    return;
  const local = workspace.workspaceFolders?.some(
    ({ uri }) => uri.scheme === 'file' && uri.fsPath === row.cwd
  );
  if (!local) return;
  try {
    if (!fs.statSync(row.cwd).isDirectory()) return;
  } catch {
    return;
  }
  // The first connection must confirm a restricted mode even if the CLI or
  // a saved project preference defaults to automatic edits.
  const restrictedMode = row.provider === 'cursor' && row.restrictedMode !== 'plan' ? 'ask' : 'plan';
  return { ...row, remote: true, restrictedMode };
}

async function restoreCodex(id, { client, untouched, make, commit, discard, unavailable }) {
  for (let attempt = 0; attempt < 2 && untouched(); attempt++) {
    let restored;
    try {
      const thread = await client.read(id);
      if (!untouched() || thread.archived || !thread.cwd || !fs.existsSync(thread.cwd)) return;
      restored = make(thread);
      await restored.load();
      if (!untouched()) return;
      commit(restored);
      return;
    } catch {
      if (!untouched()) return;
      if (attempt) unavailable();
    } finally {
      if (restored) discard(restored);
    }
    if (!attempt) await new Promise((resolve) => setTimeout(resolve, 400));
  }
}
module.exports = { startupSession, restoreCodex };
