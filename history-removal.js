'use strict';
const {viText} = require('./localization');
const path = require('node:path');

async function removeHistory(v, db, doc) {
  const { window, workspace, l10n } = v;
  const current = () => workspace.isTrusted && !doc.isClosed &&
    window.activeTextEditor?.document === doc && doc.uri.scheme === 'file';
  if (!current()) return;
  const uri = doc.uri.toString();
  const records = await db.list(uri);
  if (!current()) return;
  if (!records.length) return window.showInformationMessage(l10n.t('No saved answers for this file.'));
  const rows = records.map(item => ({
    label: 'L' + (item.start + 1) + '  ' + item.question.replace(/\s+/g, ' ').slice(0, 120),
    description: new Date(item.time).toLocaleString(viText.locale),
    id: item.id
  }));
  const selected = await window.showQuickPick(rows, {
    title: l10n.t('Select saved answers to delete from {0}', path.basename(doc.fileName)),
    canPickMany: true
  });
  if (!selected?.length || !current()) return;
  const remove = l10n.t('Delete');
  const action = await window.showWarningMessage(
    l10n.t('Delete {0} local answers?', selected.length),
    { modal: true, detail: doc.fileName }, remove
  );
  if (action !== remove || !current()) return;
  for (const item of selected) await db.remove(uri, item.id);
}

module.exports = { removeHistory };
