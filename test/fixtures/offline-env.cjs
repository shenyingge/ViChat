'use strict';
const path = require('node:path');

// Build from scratch. Never pass through a CLI login, proxy, npm token or Node preload.
function offlineEnv(dir) {
  return {
    HOME: dir,
    USERPROFILE: dir,
    CODEX_HOME: dir,
    XDG_CONFIG_HOME: dir,
    TEMP: dir,
    TMP: dir,
    TMPDIR: dir,
    PATH: path.dirname(process.execPath),
    ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {})
  };
}
module.exports = { offlineEnv };
