'use strict';
const { window, extensions } = require('vscode');
const { publisher, name } = require('./package.json');
// The function can exist even when the workbench has removed the proposal
// from the installed extension's runtime manifest.
const granted = extensions.getExtension(publisher + '.' + name)?.packageJSON.enabledApiProposals;
module.exports = granted?.includes('editorInsets') && typeof window.createWebviewTextEditorInset === 'function'
  ? window.createWebviewTextEditorInset.bind(window)
  : null;
