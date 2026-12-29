'use strict';
const { createHash } = require('node:crypto');

// ACP replay may omit cancellation, denied requests and timing. Match only
// the same turn of the same session. Never store a second transcript.
const limit = 32;
function signature(id, index, row) {
  return createHash('sha256')
    .update(JSON.stringify([id, index, row.question, (row.files || []).map(f => f.name), row.text]))
    .digest('hex');
}

function modelLabel(value) {
  return typeof value === 'string' && value.length <= 120 && !/[\x00-\x1f\u202a-\u202e]/.test(value)
    ? { modelName: value } : {};
}

function clean(value) {
  if (!Array.isArray(value)) return [];
  const result = [];
  for (const item of value.slice(-limit)) {
    if (!item || typeof item.key !== 'string' || !/^[a-f0-9]{64}$/.test(item.key) ||
        !Number.isSafeInteger(item.ms) || item.ms < 0) continue;
    const status = ['stopped', 'denied'].includes(item.status) ? item.status : '';
    result.push({ key: item.key, ms: item.ms, status, ...modelLabel(item.modelName) });
  }
  return result;
}

function remember(info, id, index, row, status) {
  const key = signature(id, index, row);
  return [...info.filter(item => item.key !== key), { key, ms: row.durationMs, status, ...modelLabel(row.modelName) }].slice(-limit);
}

function lookup(info, id, index, row) {
  if (!info.length) return;
  const key = signature(id, index, row);
  return info.find(item => item.key === key);
}

module.exports = { clean, remember, lookup };
