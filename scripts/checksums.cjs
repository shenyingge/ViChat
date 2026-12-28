'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { version } = require('../package.json');

function verify(dir) {
  const expected = new Set(
    ['stable', 'insiders'].map((channel) => 'ViChat-' + version + '-' + channel + '.vsix')
  );
  const lines = fs.readFileSync(path.join(dir, 'SHA256SUMS'), 'utf8').trim().split(/\r?\n/);
  assert.deepEqual(new Set(fs.readdirSync(dir).filter((name) => name.endsWith('.vsix'))), expected);
  for (const line of lines) {
    const match = /^([a-f0-9]{64})  \.\/(ViChat-[0-9.]+-[a-z]+\.vsix)$/.exec(line);
    assert.ok(match && expected.delete(match[2]), 'Invalid checksum manifest');
    const file = path.join(dir, match[2]);
    assert.ok(fs.lstatSync(file).isFile());
    const hash = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    assert.equal(hash, match[1], 'Checksum mismatch for ' + match[2]);
  }
  assert.equal(expected.size, 0, 'Incomplete checksum manifest');
}
if (require.main === module) {
  verify(path.resolve(__dirname, '../dist'));
  console.log('Verified both release checksums.');
}
module.exports = { verify };
