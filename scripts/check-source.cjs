'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const names = ['README', 'GUIDE', 'CHANGELOG', 'CONTRIBUTING', 'SECURITY', 'PRIVACY', 'TESTING', 'RELEASING'];

function checkIdentity(pkg, repo) {
  const match = /^https:\/\/github\.com\/([\w-]+\/[\w.-]+)\.git$/.exec(pkg.repository?.url);
  assert.ok(match && pkg.repository.type === 'git', 'Expected an HTTPS GitHub repository');
  const base = 'https://github.com/' + match[1];
  assert.equal(pkg.homepage, base + '#readme');
  assert.equal(pkg.bugs.url, base + '/issues');
  assert.equal(pkg.private, true);
  if (repo !== undefined) {
    assert.equal(repo.toLowerCase(), match[1].toLowerCase(), 'Unexpected release repository');
  }
  return match[1];
}

function checkDocs(name, pkg) {
  const source = read(name);
  const translated = name.endsWith('.zh-CN.md');
  const other = name.replace(/(?:\.zh-CN)?\.md$/, translated ? '.md' : '.zh-CN.md');
  assert.ok(source.slice(0, 160).includes('](' + other + ')'), name + ' needs a language switch');
  if (translated) assert.match(source, /\p{Script=Han}/u);
  for (const [, link] of source.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^https:\/\//.test(link)) continue;
    const [file, fragment] = link.split('#');
    const target = path.resolve(root, file || name);
    assert.ok(target.startsWith(root + path.sep) && fs.existsSync(target), name + ' missing ' + link);
    if (fragment && target.endsWith('.md')) {
      const anchors = Array.from(fs.readFileSync(target, 'utf8').matchAll(/^#+ (.+)$/gm), (m) =>
        m[1]
          .toLowerCase()
          .replace(/[^\p{L}\p{N} _-]/gu, '')
          .replaceAll(' ', '-')
      );
      assert.ok(anchors.includes(fragment), name + ' invalid anchor ' + fragment);
    }
  }
  if (name.startsWith('CHANGELOG')) assert.equal(source.match(/^## (\d+\.\d+\.\d+)$/m)?.[1], pkg.version);
  if (name.startsWith('README'))
    assert.ok(source.includes(pkg.publisher + '.' + pkg.name), 'README extension ID differs');
  if (name.startsWith('RELEASING')) {
    for (const key of ['VICHAT_GITHUB_RELEASE', 'VICHAT_MARKETPLACE', 'VICHAT_RELEASE_SHA', 'OIDC'])
      assert.ok(source.includes(key));
  }
  return [...source.matchAll(/```sh\n([\s\S]*?)```/g)].map((m) => m[1].trim());
}

function checkSource(repo) {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json')).packages[''];
  require('./check-vendor.cjs').checkVendor();
  const owner = checkIdentity(pkg, repo);
  for (const key of ['name', 'version', 'license']) assert.equal(lock[key], pkg[key], key);
  assert.equal(pkg.license, 'MIT');
  assert.match(read('LICENSE'), /^MIT License[\s\S]+Copyright[\s\S]+Permission is hereby granted/);
  for (const file of ['THIRD_PARTY_NOTICES.txt', 'vendor/jsonc-parser/LICENSE.md'])
    assert.ok(read(file).length > 500);
  for (const name of names) {
    const en = checkDocs(name + '.md', pkg);
    const zh = checkDocs(name + '.zh-CN.md', pkg);
    assert.deepEqual(en, zh, name + ' command examples differ between languages');
  }
  for (const file of [
    '.github/ISSUE_TEMPLATE/bug_report.md',
    '.github/ISSUE_TEMPLATE/feature_request.md',
    '.github/PULL_REQUEST_TEMPLATE.md'
  ]) {
    const template = read(file);
    assert.match(template, /\p{Script=Han}/u);
    assert.match(template, /^## [A-Za-z]/m);
  }
  console.log(
    'Verified ' +
      names.length +
      ' bilingual guides, repository metadata, license files and templates for ' +
      owner
  );
}

if (require.main === module)
  checkSource(process.argv.includes('--release') ? process.env.GITHUB_REPOSITORY || '' : undefined);
module.exports = { checkSource, checkIdentity };
