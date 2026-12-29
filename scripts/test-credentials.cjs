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

// Downloaded Electron builds lack a configured SUID helper on Actions Linux runners.
// Keep both offline test launches consistent without affecting local workbenches.
function hostedDisplayArgs(platform = process.platform, actions = process.env.GITHUB_ACTIONS) {
  return platform === 'linux' && actions === 'true' ? ['--no-sandbox', '--disable-dev-shm-usage'] : [];
}

module.exports = { testCredentials, hostedDisplayArgs };
