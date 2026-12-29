'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { createIndex, valid, fields } = require('./index-store');
const { validAnswer } = require('../../inline-store');

const maximum = 64 * 1024 * 1024;
const hash = /^[a-f0-9]{64}$/;
const record = /^\d{13}-[a-f0-9-]{36}\.json$/;
const preference =
  /^vichat\.(?:model\.v1\.thread\.[a-f0-9]{64}|inline\.preferences\.v1\.(?:codex|cursor|antigravity))$/;
const lists = ['vichat.localDirs', 'vichat.recentDirs', 'vichat.pinned'];
const answerKeys = [
  'question',
  'answer',
  'provider',
  'time',
  'start',
  'column',
  'newlines',
  'length',
  'prefix',
  'lines',
  'digest'
];
const preferenceKeys = [
  'model',
  'modelName',
  'effort',
  'tier',
  'serviceTier',
  'speedName',
  'effortName',
  'speedOption',
  'effortOption',
  'modelOptions'
];
const pick = (value, keys) =>
  Object.fromEntries(keys.filter((key) => Object.hasOwn(value, key)).map((key) => [key, value[key]]));
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const check = (ok) => {
  if (!ok) throw Error('Invalid or incomplete ViChat backup');
};

function options(value) {
  check(value && typeof value === 'object' && !Array.isArray(value));
  return Object.fromEntries(
    Object.entries(value).filter(
      ([key, v]) => !['mode', '__proto__', 'prototype', 'constructor'].includes(key) && typeof v === 'string'
    )
  );
}
function clean({ sessions, settings, answers }) {
  check(
    Array.isArray(sessions) && sessions.length <= 250 && Array.isArray(answers) && Array.isArray(settings)
  );
  const unique = new Set();
  function once(key) {
    check(!unique.has(key));
    unique.add(key);
  }
  return {
    sessions: sessions.map((row) => {
      check(valid(row));
      once(row.id);
      const out = pick(row, fields);
      if (out.turnInfo != null) out.turnInfo = require('./turn-info').clean(out.turnInfo);
      if (out.modelOptions != null) out.modelOptions = options(out.modelOptions);
      if (!['ask', 'plan', 'default'].includes(out.restrictedMode)) delete out.restrictedMode;
      check(['projectId', 'name'].every((k) => out[k] == null || typeof out[k] === 'string'));
      return out;
    }),
    settings: settings.map(([key, value]) => {
      check(typeof key === 'string');
      once(key);
      if (lists.includes(key)) {
        check(
          Array.isArray(value) &&
            value.every((x) => typeof x === 'string' && (key === 'vichat.pinned' || path.isAbsolute(x)))
        );
        return [key, value];
      }
      check(preference.test(key) && value && typeof value === 'object' && !Array.isArray(value));
      const prefs = pick(value, preferenceKeys);
      if (prefs.modelOptions != null) prefs.modelOptions = options(prefs.modelOptions);
      check(
        Object.entries(prefs).every(
          ([key, v]) => key === 'modelOptions' || v == null || typeof v === 'string'
        )
      );
      return [key, prefs];
    }),
    answers: answers.map(({ folder, id, data }) => {
      check(
        typeof folder === 'string' &&
          hash.test(folder) &&
          typeof id === 'string' &&
          record.test(id) &&
          validAnswer(data)
      );
      once(folder + '/' + id);
      return { folder, id, data: pick(data, answerKeys) };
    })
  };
}
async function exists(file) {
  try {
    return await fs.lstat(file);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
}
async function directory(dir, create = false) {
  if (create) await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const info = await exists(dir);
  if (!info) return false;
  check(info.isDirectory());
  return true;
}
async function read(file, limit = maximum) {
  const info = await exists(file);
  check(info?.isFile() && info.size <= limit);
  const raw = await fs.readFile(file);
  check(raw.length <= limit);
  return { data: JSON.parse(raw.toString('utf8')), bytes: raw.length };
}
// Publish a complete file without replacing a backup or another window's record.
async function publish(file, body) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(tmp, body, { flag: 'wx', mode: 0o600 });
    await fs.link(tmp, file);
  } finally {
    await fs.rm(tmp, { force: true });
  }
}
async function exportBackup(root, state, file) {
  await directory(root);
  await directory(path.join(root, 'acp-index-v2'));
  const sessions = createIndex(root, state, () => {
    throw Error('Unreadable index');
  }).list();
  const settings = state
    .keys()
    .filter((key) => lists.includes(key) || preference.test(key))
    .map((key) => [key, state.get(key)]);
  const base = path.join(root, 'inline-answers'),
    answers = [];
  let remaining = maximum;
  if (await directory(base))
    for (const folder of await fs.readdir(base)) {
      if (!hash.test(folder)) continue;
      const dir = path.join(base, folder);
      check(await directory(dir));
      for (const id of await fs.readdir(dir)) {
        if (!record.test(id)) continue;
        const { data, bytes } = await read(path.join(dir, id), remaining);
        remaining -= bytes;
        answers.push({ folder, id, data });
      }
    }
  const payload = clean({ sessions, settings, answers });
  const body = JSON.stringify({ format: 'vichat-local-v1', payload, checksum: digest(payload) });
  check(Buffer.byteLength(body) <= maximum);
  await publish(file, body);
}
async function importBackup(root, state, file) {
  const { data } = await read(file);
  check(data?.format === 'vichat-local-v1' && data.payload && digest(data.payload) === data.checksum);
  const { sessions, settings, answers } = clean(data.payload);
  await directory(root, true);
  await directory(path.join(root, 'acp-index-v2'));
  const base = path.join(root, 'inline-answers');
  await directory(base);
  for (const folder of new Set(answers.map((a) => a.folder))) await directory(path.join(base, folder));
  const current = createIndex(root, state, () => {
    throw Error('Unreadable index');
  }).list();
  const missing = sessions.filter((row) => !current.some((x) => x.id === row.id));
  check(current.length + missing.length <= 250);
  let added = 0;
  // Import as a legacy fallback. Immutable v2 records always take precedence.
  // Repeating an interrupted import fills gaps without replacing newer data.
  if (missing.length) {
    const prior = state.get('vichat.acp.v1', []);
    check(Array.isArray(prior));
    await state.update('vichat.acp.v1', [...prior, ...missing]);
    added += missing.length;
  }
  for (const [key, value] of settings)
    if (state.get(key) === undefined) {
      await state.update(key, value);
      added++;
    }
  for (const { folder, id, data } of answers) {
    const dir = path.join(base, folder);
    await directory(dir, true);
    try {
      await publish(path.join(dir, id), JSON.stringify(data));
      added++;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
  return { added, skipped: sessions.length + settings.length + answers.length - added };
}
module.exports = { exportBackup, importBackup };
