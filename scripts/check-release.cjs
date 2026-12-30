'use strict';
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const manifest = require('../package.json');

function checkVersion(pkg, tag, marketplace) {
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  if (tag !== undefined) assert.equal(tag, 'v' + pkg.version, 'Release tag must match package.json');
  if (marketplace) {
    assert.ok(tag, 'Marketplace publishing requires a version tag');
    assert.equal(pkg.publisher, 'shenyingge', 'Unexpected Marketplace publisher');
    assert.equal(pkg.name, 'vichat', 'Unexpected extension name');
    assert.equal(pkg.displayName, 'ViChat', 'Unexpected Marketplace display name');
  }
}

function checkPackage(pkg, variant) {
  for (const key of ['name','publisher','version','license','homepage']) assert.equal(pkg[key],manifest[key],key);
  assert.deepEqual(pkg.repository,manifest.repository);
  assert.deepEqual(pkg.bugs,manifest.bugs);
  assert.equal(pkg.enableProposedApi, undefined);
  assert.deepEqual(pkg.enabledApiProposals,variant==='insiders'?['editorInsets']:undefined);
  assert.equal(pkg.scripts,undefined);
  assert.equal(pkg.overrides,undefined);
  assert.equal(pkg.devDependencies,undefined);
}

function checkDist() {
  const release = process.env.GITHUB_EVENT_NAME === 'push' && process.env.GITHUB_REF_TYPE === 'tag';
  checkVersion(manifest, release ? process.env.GITHUB_REF_NAME || '' : undefined, process.argv.includes('--marketplace'));
  const dir = path.resolve(__dirname,'../dist');
  const sourceDir = path.resolve(__dirname,'../src');
  const modules = fs.readdirSync(sourceDir,{recursive:true})
    .filter(name=>name.endsWith('.js')).map(name=>'src/'+name.split(path.sep).join('/'));
  assert.ok(modules.includes('src/chat/controller.js'));
  const variants = ['stable','insiders'];
  const names = variants.map(v=>'ViChat-'+manifest.version+'-'+v+'.vsix');
  assert.deepEqual(fs.readdirSync(dir).filter(f=>f.endsWith('.vsix')).sort(),[...names].sort());
  for (const [index,name] of names.entries()) {
    const file = path.join(dir,name);
    const unzip = (...args) => execFileSync('unzip',args,{encoding:'utf8'});
    unzip('-tq',file);
    const files = unzip('-Z1',file).trim().split('\n');
    assert.equal(new Set(files).size,files.length,'Duplicate archive paths');
    for (const entry of files) {
      assert.ok(!entry.startsWith('/') && !entry.includes('\\') && !entry.split('/').includes('..'),entry);
      assert.ok(!/(?:^|\/)(?:\.env(?:\..*)?|\.npmrc|\.git|coverage|reports|__pycache__)(?:$|\/)|\.(?:log|pem|key|p12|vsix|vichat-backup)$/i.test(entry),entry);
    }
    for (const needed of ['package.json','main.js',...modules,'localization.js','package.nls.json','package.nls.zh-cn.json',
      'l10n/ui.zh-cn.json','l10n/web.zh-cn.json','l10n/reader.zh-cn.json','l10n/bundle.l10n.zh-cn.json']) {
      assert.ok(files.includes('extension/'+needed),needed);
    }
    assert.ok(files.every(f=>!/^extension\/(?:test|scripts|node_modules|\.github)\//.test(f)));
    const license = files.find(f => /^extension\/license(?:\.(?:txt|md))?$/i.test(f));
    assert.ok(license,'Project license missing');
    assert.equal(unzip('-p',file,license).trim(),fs.readFileSync(path.join(__dirname,'../LICENSE'),'utf8').trim());
    assert.ok(files.includes('extension/THIRD_PARTY_NOTICES.txt'));
    assert.ok(files.includes('extension/vendor/jsonc-parser/LICENSE.md'));
    require('./check-vendor.cjs').verifyVendor(
      files.filter(name => name.startsWith('extension/')).map(name => name.slice('extension/'.length)),
      name => execFileSync('unzip', ['-p', file, 'extension/' + name], { maxBuffer: 16 * 1024 * 1024 })
    );
    const listing = unzip('-p',file,'extension/readme.md');
    for (const locale of ['en', 'zh-cn']) {
      for (const clip of ['tour', 'inline']) {
        const file = 'docs/videos/' + clip + '.' + locale + '.mp4';
        assert.ok(listing.includes('https://github.com/shenyingge/ViChat/blob/v' +
          manifest.version + '/' + file + ')'), 'Missing demo video: ' + file);
      }
    }
    for (const page of ['PRIVACY', 'SECURITY']) {
      for (const suffix of ['', '.zh-CN']) {
        assert.ok(listing.includes('https://github.com/shenyingge/ViChat/blob/main/' + page + suffix + '.md)'));
      }
    }
    checkPackage(JSON.parse(unzip('-p',file,'extension/package.json')),variants[index]);
    console.log('Verified '+name);
  }
}
if (require.main===module) checkDist();
module.exports = {checkVersion,checkPackage};
