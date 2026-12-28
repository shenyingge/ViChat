'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');

function bilingual(name, englishAnchor) {
  const english = fs.readFileSync(path.join(root, name + '.md'), 'utf8');
  const chinese = fs.readFileSync(path.join(root, name + '.zh-CN.md'), 'utf8');
  // The store renders the VSIX without a checkout. Keep release screenshots
  // pinned to the corresponding version and link policy pages to current text.
  const version = require('../package.json').version;
  const base = 'https://github.com/shenyingge/ViChat';
  const standalone = text => text
    .replace(/<!-- repository-only -->[\s\S]*?<!-- end-repository-only -->\n*/g, '')
    .replace(/\]\((docs\/images\/sidebar\.[\w-]+\.png)\)/g,
      '](https://raw.githubusercontent.com/shenyingge/ViChat/v' + version + '/$1)')
    .replace(/\]\(((?:PRIVACY|SECURITY)(?:\.zh-CN)?\.md)\)/g, '](' + base + '/blob/main/$1)');
  return standalone(english).trimEnd().replace('(' + name + '.zh-CN.md)', '(#simplified-chinese)') +
    '\n\n---\n\n' + standalone(chinese).replace(/^# .*/m, '# Simplified Chinese')
      .replace('(' + name + '.md)', '(#' + englishAnchor + ')')
      .replace('(README.md#local-backup-and-restore)', '(#local-backup-and-restore)');
}

function stage(target, dir) {
  if (!['stable', 'insiders'].includes(target)) throw Error('Choose stable or insiders.');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  if (manifest.enabledApiProposals || manifest.enableProposedApi) {
    throw Error('The source manifest must use stable APIs only.');
  }
  delete manifest.scripts;
  delete manifest.devDependencies;
  delete manifest.overrides;
  delete manifest.private;
  const insiders = target === 'insiders';
  if (insiders) manifest.enabledApiProposals = ['editorInsets'];
  else delete manifest.contributes.configuration.properties['vichat.inlineComposer'];

  for (const file of fs.readdirSync(root, { withFileTypes: true })) {
    const name = file.name;
    if (file.isDirectory() && ['src', 'reader', 'vendor', 'media', 'l10n'].includes(name)) {
      fs.cpSync(path.join(root, name), path.join(dir, name), { recursive: true });
    } else if (file.isFile() && (/^[a-z0-9-]+\.js$/.test(name) ||
        /^package\.nls(\.[a-z-]+)?\.json$/.test(name) || /^LICENSE(\.md|\.txt)?$/.test(name) ||
        ['pdfjs.mjs', 'chat.html', 'cursor-usage.py', 'THIRD_PARTY_NOTICES.txt', '.vscodeignore'].includes(name))) {
      fs.copyFileSync(path.join(root, name), path.join(dir, name));
    }
  }
  // Use Simplified Chinese in other Chinese locales when only these two languages ship.
  for (const alias of ['zh','zh-tw']) {
    fs.copyFileSync(path.join(dir,'package.nls.zh-cn.json'),path.join(dir,'package.nls.'+alias+'.json'));
    fs.copyFileSync(path.join(dir,'l10n/bundle.l10n.zh-cn.json'),path.join(dir,'l10n/bundle.l10n.'+alias+'.json'));
  }
  if (insiders) {
    fs.copyFileSync(path.join(__dirname, 'insiders-insets.cjs'), path.join(dir, 'editor-insets.js'));
  }
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'README.md'), bilingual('README', 'vichat'));
  fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), bilingual('CHANGELOG', 'vichat-release-notes'));
  return manifest;
}

function build(target) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vichat-build-'));
  try {
    const manifest = stage(target, dir);
    const dist = path.join(root, 'dist');
    fs.mkdirSync(dist, { recursive: true });
    const out = path.join(dist, 'ViChat-' + manifest.version + '-' + target + '.vsix');
    const vsce = require.resolve('@vscode/vsce/vsce');
    execFileSync(process.execPath, [vsce, 'package', '--no-dependencies', '--out', out],
      { cwd: dir, stdio: ['ignore', 'inherit', 'inherit'] });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

if (require.main === module) build(process.argv[2]);
module.exports = { stage };
