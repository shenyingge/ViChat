'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const inventory = require('../vendor/inventory.json');
const root = path.resolve(__dirname, '..');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const catalog = 'vendor/inventory.json';
const notice = 'THIRD_PARTY_NOTICES.txt';

function verifyVendor(names, read) {
  const expected = new Map([[notice, inventory.noticesSha256], [catalog, digest(fs.readFileSync(path.join(root, catalog)))]]);
  for (const item of inventory.packages) {
    assert.match(item.version, /^\d+\.\d+\.\d+$/);
    assert.match(item.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
    assert.ok(item.license && item.name && Object.keys(item.files).length);
    for (const [name, file] of Object.entries(item.files)) {
      assert.ok(file.source && !expected.has(name), name);
      expected.set(name, file.sha256);
    }
  }
  const bundled = names.filter(name =>
    /^(?:vendor\/|media\/vendor\/|pdfjs\.mjs$|THIRD_PARTY_NOTICES\.txt$)|\.min\.(?:js|css)$/.test(name)
  );
  assert.deepEqual(bundled.sort(), [...expected.keys()].sort(), 'Bundled file list changed');
  for (const [name, sha] of expected) assert.equal(digest(read(name)), sha, 'Bundled file changed: ' + name);
}

function checkVendor() {
  const names = ['media', 'vendor'].flatMap(dir =>
    fs.readdirSync(path.join(root, dir), { recursive: true })
      .map(file => dir + '/' + file.split(path.sep).join('/'))
      .filter(name => !fs.lstatSync(path.join(root, name)).isDirectory())
  );
  verifyVendor([...names, notice, 'pdfjs.mjs'], name => {
    const file = path.join(root, name);
    assert.ok(fs.lstatSync(file).isFile(), name);
    return fs.readFileSync(file);
  });
}
module.exports = { checkVendor, verifyVendor };
