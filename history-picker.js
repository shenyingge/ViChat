'use strict';

// A follow-up is available only when its original code was located unambiguously.
async function chooseHistory(v, rows, preview) {
  const picker = v.window.createQuickPick();
  const follow = {
    iconPath: new v.ThemeIcon('reply'),
    tooltip: v.l10n.t('Ask a follow-up about this code')
  };
  picker.title = v.l10n.t('Answers for the current file');
  picker.placeholder = v.l10n.t('Enter opens an answer. Use the reply button to ask a follow-up.');
  picker.matchOnDescription = true;
  picker.items = rows.map(row => row.item.range ? { ...row, buttons: [follow] } : row);
  try {
    return await new Promise(resolve => {
      picker.onDidChangeActive(active => preview(active[0]));
      picker.onDidAccept(() => {
        const row = picker.selectedItems[0] || picker.activeItems[0];
        if (row) resolve({ row, follow: false });
      });
      picker.onDidTriggerItemButton(({ item }) => {
        if (item.item.range) resolve({ row: item, follow: true });
      });
      picker.onDidHide(() => resolve(undefined));
      picker.show();
    });
  } finally {
    picker.hide();
    picker.dispose();
  }
}

module.exports = { chooseHistory };
