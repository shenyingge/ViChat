'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const yaml = require('yaml');
const pkg = require('../package.json');
const { stage } = require('../scripts/package.cjs');
const { checkSource, checkIdentity } = require('../scripts/check-source.cjs');
const root = path.join(__dirname, '..');

test('Both AI installation prompts pin the current release and include runnable commands', () => {
  const clone = 'git clone --depth 1 --branch v' + pkg.version + ' ' + pkg.repository.url + ' ViChat-' + pkg.version;
  const apply = 'node scripts/install-insiders.cjs --apply';
  for (const name of ['README.md', 'README.zh-CN.md']) {
    const text = fs.readFileSync(path.join(root, name), 'utf8');
    const prompt = text.match(/```text\n([\s\S]*?)```/)[1].split('\n');
    for (const command of [clone, apply, 'npm ci --ignore-scripts && ' + apply]) {
      assert.ok(prompt.includes(command), 'Missing command in ' + name + ' ' + command);
    }
  }
  assert.ok(fs.existsSync(path.join(root, 'scripts/install-insiders.cjs')));
});

test('Source and localized guide links, versions, IDs and shell examples stay aligned', () => {
  checkSource();
  assert.throws(() => checkIdentity(pkg, ''));
  assert.throws(() => checkIdentity(pkg, 'other/fork'));
  assert.throws(() => checkIdentity({ ...pkg, homepage: pkg.bugs.url }));
  assert.throws(() =>
    checkIdentity({
      ...pkg,
      repository: { type: 'git', url: 'https://user:secret@github.com/user/project.git' }
    })
  );
  const owner = checkIdentity(pkg);
  assert.equal(checkIdentity(pkg, owner.toUpperCase()), owner);
});

test('Both VSIX variants keep license notices and exclude repository-only material', (t) => {
  for (const target of ['stable', 'insiders']) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vi-oss-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
    const manifest = stage(target, dir);
    assert.equal(manifest.license, pkg.license);
    assert.deepEqual(manifest.repository, pkg.repository);
    for (const name of ['LICENSE', 'THIRD_PARTY_NOTICES.txt', 'vendor/jsonc-parser/LICENSE.md'])
      assert.deepEqual(fs.readFileSync(path.join(dir, name)), fs.readFileSync(path.join(root, name)));
    assert.ok(!fs.existsSync(path.join(dir, 'docs')));
    const readme = fs.readFileSync(path.join(dir, 'README.md'), 'utf8');
    assert.doesNotMatch(readme, /repository-only|\]\((?!https:\/\/|#)/);
    for (const locale of ['en', 'zh-cn']) {
      for (const clip of ['tour', 'inline']) {
        const file = 'docs/videos/' + clip + '.' + locale + '.mp4';
        assert.ok(readme.includes('https://github.com/shenyingge/ViChat/blob/v' +
          pkg.version + '/' + file + ')'), 'Missing demo video: ' + file);
        const video = fs.readFileSync(path.join(root, file));
        assert.equal(video.toString('ascii', 4, 8), 'ftyp');
        assert.ok(video.includes(Buffer.from('avc1')), 'Expected an H.264 video');
      }
    }
    for (const page of ['PRIVACY', 'SECURITY']) {
      for (const suffix of ['', '.zh-CN']) {
        assert.ok(readme.includes('https://github.com/shenyingge/ViChat/blob/main/' + page + suffix + '.md'));
      }
    }
    for (const suffix of ['', '.zh-CN']) {
      assert.ok(readme.includes('https://github.com/shenyingge/ViChat/blob/main/GUIDE' + suffix + '.md#'));
    }
    assert.ok(readme.indexOf('Local backup and restore') < readme.indexOf('# Simplified Chinese'));
    assert.match(readme, /# Simplified Chinese[\s\S]*64 MiB/);
  }
});

test('Dependency reviews cover npm and Actions without auto-merge or custom registry tokens', () => {
  const config = yaml.parse(fs.readFileSync(path.join(root, '.github/dependabot.yml'), 'utf8'));
  assert.equal(config.version, 2);
  assert.deepEqual(config.updates.map((u) => u['package-ecosystem']).sort(), ['github-actions', 'npm']);
  assert.equal(config.registries, undefined);
  for (const u of config.updates) {
    assert.equal(u.schedule.interval, 'weekly');
    assert.equal(u.directory, '/');
  }
});

test('The bundled inventory rejects additions, omissions and changed assets or notices', () => {
  const { verifyVendor } = require('../scripts/check-vendor.cjs');
  const names = ['THIRD_PARTY_NOTICES.txt', 'vendor/inventory.json',
    ...require('../vendor/inventory.json').packages.flatMap(item => Object.keys(item.files))];
  const read = name => fs.readFileSync(path.join(root, name));
  verifyVendor(names, read);
  assert.throws(() => verifyVendor([...names, 'media/vendor/new.js'], read), /file list changed/);
  assert.throws(() => verifyVendor(names.slice(1), read), /file list changed/);
  for (const file of ['THIRD_PARTY_NOTICES.txt', 'media/vendor/katex.min.js', 'pdfjs.mjs']) {
    assert.throws(() => verifyVendor(names, name => name === file ? Buffer.alloc(0) : read(name)), /file changed/);
  }
});
