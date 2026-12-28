'use strict';

// VS Code reloads the extension host when the display language changes.
// PDF extraction runs in a worker without the VS Code module.
function hostLanguage() {
  try { return require('vscode').env.language; }
  catch { return require('node:worker_threads').workerData?.language; }
}

function translator(language) {
  const chinese = /^zh(?:[-_]|$)/i.test(language || '');
  const labels = chinese ? require('./l10n/ui.zh-cn.json') : {};
  const web = chinese ? require('./l10n/web.zh-cn.json') : {};
  function viText(message, ...values) {
    const text = Object.hasOwn(labels, message) ? labels[message] : message;
    return values.length ? text.replace(/\{(\d+)\}/g, (match, i) => values[i] ?? match) : text;
  }
  viText.locale = chinese ? 'zh-CN' : 'en';
  viText.reader = chinese ? require('./l10n/reader.zh-cn.json') : {};
  viText.script = () => {
    const data = JSON.stringify(web).replaceAll('<', '\\u003c');
    return 'const viText = (labels => message => Object.hasOwn(labels, message) ? labels[message] : message)(' +
      data + '); viText.locale = ' + JSON.stringify(viText.locale) + ';';
  };
  // Only run on the bundled template, before any user data is loaded.
  viText.html = template => template.replaceAll('%%LANG%%', viText.locale)
    .replace(/\{\{vi:([^}]+)\}\}/g, (_, key) => viText(key)
      .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'))
    .replace('%%LANGUAGE_SCRIPT%%', () => viText.script());
  return viText;
}

module.exports = { viText: translator(hostLanguage()), translator };
