'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const limit = 250;
const filename = /^\d{16}-[a-f0-9-]{36}\.json$/;
const fields = [
  'id',
  'sid',
  'provider',
  'cwd',
  'projectId',
  'name',
  'model',
  'modelOptions',
  'restrictedMode',
  'turnInfo',
  'updatedAt'
];

function valid(row) {
  return (
    row &&
    ['cursor', 'antigravity'].includes(row.provider) &&
    typeof row.id === 'string' &&
    row.id.startsWith('acp:') &&
    typeof row.sid === 'string' &&
    row.sid.length > 0 &&
    typeof row.cwd === 'string' &&
    path.isAbsolute(row.cwd) &&
    (row.model == null || typeof row.model === 'string')
  );
}

// Each save commits an immutable record. Other windows never replace a shared
// snapshot. A scan touches the directory and reads only previously unseen files.
function createIndex(storage, state, warn) {
  const dir = path.join(storage, 'acp-index-v2');
  const cache = new Map();
  let warned = false;
  function report() {
    if (!warned) warn();
    warned = true;
  }
  function names() {
    try {
      return fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && filename.test(entry.name))
        .map((entry) => entry.name)
        .sort()
        .reverse();
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      return [];
    }
  }
  function scan(retry = true) {
    const rows = new Map(),
      obsolete = [];
    let files = [];
    try {
      files = names();
    } catch {
      report();
      files = [...cache.keys()].sort().reverse();
    }
    const present = new Set(files);
    for (const key of cache.keys()) if (!present.has(key)) cache.delete(key);
    for (const file of files) {
      let row = cache.get(file);
      if (!row) {
        try {
          row = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
          if (!valid(row)) throw Error('Invalid session entry');
          cache.set(file, row);
        } catch (e) {
          if (e.code === 'ENOENT' && retry) return scan(false);
          if (e.code !== 'ENOENT') report();
          continue;
        }
      }
      if (rows.has(row.id) || rows.size >= limit) obsolete.push(file);
      else rows.set(row.id, row);
    }
    // The original Memento remains readable by earlier versions.
    const legacy = state.get('vichat.acp.v1', []);
    if (Array.isArray(legacy)) {
      for (const row of legacy) {
        if (rows.size >= limit) break;
        if (valid(row) && !rows.has(row.id)) rows.set(row.id, row);
      }
    }
    return { rows: [...rows.values()], obsolete };
  }
  function save(record) {
    if (!valid(record)) {
      report();
      return false;
    }
    const row = Object.fromEntries(fields.map((key) => [key, record[key]]));
    const info = require('./turn-info').clean(record.turnInfo);
    if (info.length) row.turnInfo = info;
    else delete row.turnInfo;
    let temp;
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const latest = names()[0];
      const seq = Math.max(Date.now(), latest ? Number(latest.slice(0, 16)) + 1 : 0);
      const file = String(seq).padStart(16, '0') + '-' + randomUUID() + '.json';
      temp = path.join(dir, file + '.tmp');
      fs.writeFileSync(temp, JSON.stringify(row), { flag: 'wx', mode: 0o600 });
      fs.renameSync(temp, path.join(dir, file));
      temp = undefined;
      // Only remove known superseded files after the replacement is visible.
      for (const old of scan().obsolete) {
        try {
          fs.unlinkSync(path.join(dir, old));
        } catch (e) {
          if (e.code !== 'ENOENT') report();
        }
        cache.delete(old);
      }
      return true;
    } catch {
      report();
      return false;
    } finally {
      if (temp) {
        try {
          fs.unlinkSync(temp);
        } catch {}
      }
    }
  }
  return { list: () => scan().rows, save };
}
module.exports = { createIndex, valid, fields };
