'use strict';
const { viText } = require('../../localization');
const { exportBackup, importBackup } = require('./backup');
function register(v, ctx, busy) {
  let working = false;
  const { window, workspace } = v;
  async function run(restore) {
    if (!workspace.isTrusted || working) return;
    working = true;
    try {
      const filters = { ViChat: ['vichat-backup'] };
      const file = restore
        ? (await window.showOpenDialog({ filters, canSelectMany: false }))?.[0]
        : await window.showSaveDialog({ filters });
      if (!file) return;
      const action = restore ? viText('Restore missing data') : viText('Create backup');
      const notice = restore
        ? viText(
            'Only restore a trusted local backup. Close other windows first. Existing entries are kept. No permissions are granted.'
          )
        : viText(
            'This unencrypted file can contain private prompts, answers and folder paths. Save it outside your project in a private location.'
          );
      if (
        (await window.showWarningMessage(notice, { modal: true }, action)) !== action ||
        !workspace.isTrusted
      )
        return;
      if (file.scheme !== 'file' || ctx.globalStorageUri.scheme !== 'file' || busy()) {
        return window.showWarningMessage(viText('Wait for chats to finish and choose a local file.'));
      }
      const args = [ctx.globalStorageUri.fsPath, ctx.globalState, file.fsPath];
      if (restore) {
        const { added, skipped } = await importBackup(...args);
        return window.showInformationMessage(
          viText(
            'Restored {0} items. Kept {1} existing items. Reload the window to refresh ViChat.',
            added,
            skipped
          )
        );
      }
      await exportBackup(...args);
      return window.showInformationMessage(viText('Local backup created. Keep it private.'));
    } catch {
      return window.showErrorMessage(
        viText(
          'Backup operation stopped. Check the file, available space and permissions. Export to a new file. You can retry an interrupted restore.'
        )
      );
    } finally {
      working = false;
    }
  }
  for (const restore of [true, false])
    ctx.subscriptions.push(
      v.commands.registerCommand(restore ? 'vichat.importBackup' : 'vichat.exportBackup', () => run(restore))
    );
}
module.exports = { register };
