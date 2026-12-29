'use strict';

// Only pass these switches to disposable workbenches. Electron can initialize
// its own credential store before VS Code starts the extension host.
function testCredentials(platform = process.platform) {
  return [
    ...(platform === 'darwin' ? ['--use-mock-keychain'] : []),
    '--use-inmemory-secretstorage',
    '--disable-extension=vscode.github-authentication',
    '--disable-extension=vscode.microsoft-authentication'
  ];
}

module.exports = { testCredentials };
