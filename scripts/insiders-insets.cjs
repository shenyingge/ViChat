'use strict';
const { window } = require('vscode');
module.exports = typeof window.createWebviewTextEditorInset === 'function'
  ? window.createWebviewTextEditorInset.bind(window)
  : null;
