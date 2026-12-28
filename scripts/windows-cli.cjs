'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Recent VS Code archives put resources under a commit-specific directory.
function windowsCliScript(executable) {
  const root = path.dirname(executable);
  const versions = fs.readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && /^[a-f0-9]{10,40}$/i.test(entry.name))
    .map(entry => entry.name);
  const candidates = ['', ...versions]
    .map(version => path.join(root, version, 'resources', 'app', 'out', 'cli.js'))
    .filter(file => fs.lstatSync(file, { throwIfNoEntry: false })?.isFile());
  if (candidates.length !== 1) {
    throw Error('Expected one VS Code CLI entry point, found ' + candidates.length);
  }
  return candidates[0];
}

module.exports = { windowsCliScript };
