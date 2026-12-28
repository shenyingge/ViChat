'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

const languagePack = 'ms-ceintl.vscode-language-pack-zh-hans';

// A CLI install can finish before VS Code creates the locale cache. Build
// a disposable descriptor from the installed pack's declared translations.
function languageDescriptor(extensions, profile) {
  const file = path.join(profile, 'languagepacks.json');
  if (fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8'))['zh-cn']?.translations?.vscode)
    return file;
  const entry = JSON.parse(fs.readFileSync(path.join(extensions, 'extensions.json'), 'utf8')).find(
    (item) => item.identifier?.id?.toLowerCase() === languagePack
  );
  if (
    !entry ||
    !entry.relativeLocation ||
    path.basename(entry.relativeLocation) !== entry.relativeLocation ||
    !entry.relativeLocation.toLowerCase().startsWith(languagePack + '-')
  )
    throw Error('Missing installed Chinese language pack.');
  const root = path.resolve(extensions, entry.relativeLocation);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const locale = pkg.contributes.localizations.find((item) => item.languageId === 'zh-cn');
  const translations = {};
  for (const { id, path: name } of locale.translations) {
    const target = path.resolve(root, name);
    if (!target.startsWith(root + path.sep)) throw Error('Invalid translation path');
    translations[id] = target;
  }
  if (!translations.vscode || !fs.existsSync(translations.vscode))
    throw Error('Missing VS Code translations');
  const descriptor = {
    hash: randomBytes(16).toString('hex'),
    label: locale.localizedLanguageName,
    extensions: [{ extensionIdentifier: entry.identifier, version: pkg.version }],
    translations
  };
  fs.writeFileSync(file, JSON.stringify({ 'zh-cn': descriptor }));
  return file;
}
module.exports = { languageDescriptor, languagePack };
