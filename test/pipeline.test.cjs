'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const yaml = require('yaml');
const pkg = require('../package.json');
const { verify } = require('../scripts/checksums.cjs');
const workflow = yaml.parse(
  fs.readFileSync(path.join(__dirname, '../.github/workflows/extension.yml'), 'utf8')
);
const { jobs } = workflow;

test('The CI matrix includes all supported OS families and both release variants', () => {
  const all = ['ubuntu-latest', 'windows-latest', 'macos-latest'];
  const tests = jobs.test.strategy.matrix;
  for (const os of all) assert.ok(tests.os.includes(os), os);
  assert.deepEqual(jobs.desktop.strategy.matrix.variant, ['stable', 'insiders']);
  assert.equal(jobs.desktop.needs, 'build');
  assert.equal(jobs.verified.if, 'always()');
  assert.deepEqual(new Set(jobs.verified.needs), new Set(['test', 'quality', 'sidebar', 'build', 'desktop']));
  assert.equal(jobs.release.needs, 'verified');
  assert.equal(jobs.marketplace.needs, 'release');
});

test('Preflight runs before release and OIDC is limited to the Stable publishing job', () => {
  assert.equal(workflow.on.pull_request_target, undefined);
  assert.deepEqual(workflow.permissions, { contents: 'read' });
  assert.equal(jobs.release.if, "github.event_name == 'push' && github.ref_type == 'tag' && vars.VICHAT_GITHUB_RELEASE == 'true'");
  const gate = jobs.build.steps.find(step => step.run?.includes('node scripts/check-target.cjs'));
  assert.equal(gate.if, jobs.release.if);
  assert.match(gate.run, /node scripts\/check-source.cjs --release/);
  assert.match(gate.run, /commits\/main/);
  assert.match(gate.run, /node scripts\/check-release.cjs --marketplace/);
  assert.equal(gate.env.APPROVED_SHA, '${{ vars.VICHAT_RELEASE_SHA }}');
  assert.equal(jobs.release.environment, 'github-release');
  assert.equal(jobs.marketplace.if, "vars.VICHAT_GITHUB_RELEASE == 'true' && vars.VICHAT_MARKETPLACE == 'true'");
  assert.equal(jobs.marketplace.environment, 'marketplace');
  const last = jobs.marketplace.steps.at(-1);
  assert.match(last.run, /publish --oidc --packagePath .*stable\.vsix/);
  assert.doesNotMatch(last.run, /insiders/);
  assert.deepEqual(jobs.marketplace.permissions, { contents: 'read', 'id-token': 'write' });
  assert.doesNotMatch(JSON.stringify(workflow), /VSCE_PAT|--pat\b/);
  for (const [name, job] of Object.entries(jobs)) {
    if (name !== 'release') assert.notEqual(job.permissions?.contents, 'write');
    assert.ok(job['timeout-minutes'] > 0);
    for (const step of job.steps) {
      if (name !== 'marketplace') assert.equal(job.permissions?.['id-token'], undefined);
      if (step !== last) assert.doesNotMatch(step.run || '', /vsce publish/);
      if (step.uses) assert.match(step.uses, /^actions\/[a-z-]+@[a-f0-9]{40}$/);
      if (step.uses?.startsWith('actions/checkout')) assert.equal(step.with['persist-credentials'], false);
      assert.doesNotMatch(step.run || '', /--send-test-prompts|scripts\/live\.cjs/);
    }
  }
});

test('Real provider calls are absent from all automated npm commands', () => {
  for (const [name, command] of Object.entries(pkg.scripts)) {
    if (name.startsWith('test') || name.startsWith('smoke:'))
      assert.doesNotMatch(command, /--send-test-prompts|scripts\/live\.cjs/);
  }
  assert.equal(require('../package-lock.json').packages[''].version, pkg.version);
  assert.deepEqual(require('../package-lock.json').packages[''].devDependencies, pkg.devDependencies);
  for (const value of Object.values(pkg.devDependencies)) assert.match(value, /^\d+\.\d+\.\d+$/);
});

test('Corrupt, duplicate, missing and unexpected packages fail checksum verification', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vi-digest-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (name, contents) => fs.writeFileSync(path.join(dir, name), contents);
  const packages = ['stable', 'insiders'].map((channel) => 'ViChat-' + pkg.version + '-' + channel + '.vsix');
  const lines = packages.map((name) => {
    write(name, name);
    return createHash('sha256').update(name).digest('hex') + '  ./' + name;
  });
  for (const body of [lines[0], lines[0] + '\n' + lines[0], lines.join('\n').replace('./', '../')]) {
    write('SHA256SUMS', body);
    assert.throws(() => verify(dir));
  }
  write('SHA256SUMS', lines.join('\n') + '\n');
  verify(dir);
  write(packages[0], 'tampered');
  assert.throws(() => verify(dir), /Checksum mismatch/);
  write(packages[0], packages[0]);
  write('extra.vsix', 'other');
  assert.throws(() => verify(dir));
});

test('A new VS Code profile can load installed Chinese translations without a prebuilt cache', (t) => {
  const { languageDescriptor, languagePack } = require('../scripts/language-pack.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vi-language-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const relativeLocation = languagePack + '-1.0.0';
  const pack = path.join(root, relativeLocation);
  fs.mkdirSync(pack);
  fs.writeFileSync(
    path.join(root, 'extensions.json'),
    JSON.stringify([{ relativeLocation, identifier: { id: languagePack } }])
  );
  const declare = (target) =>
    fs.writeFileSync(
      path.join(pack, 'package.json'),
      JSON.stringify({
        version: '1.0.0',
        contributes: {
          localizations: [{ languageId: 'zh-cn', translations: [{ id: 'vscode', path: target }] }]
        }
      })
    );
  declare('../outside.json');
  assert.throws(() => languageDescriptor(root, root), /Invalid translation path/);
  declare('./main.json');
  assert.throws(() => languageDescriptor(root, root), /Missing VS Code translations/);
  fs.writeFileSync(path.join(pack, 'main.json'), '{}');
  const file = languageDescriptor(root, root);
  const cached = fs.readFileSync(file, 'utf8');
  assert.equal(JSON.parse(cached)['zh-cn'].translations.vscode, path.join(pack, 'main.json'));
  assert.equal(fs.readFileSync(languageDescriptor(root, root), 'utf8'), cached);
});

test('Offline AI load tests gate packaging and releases without provider secrets', () => {
  const step = jobs.quality.steps.find(item => item.run === 'npm run test:mock:load');
  assert.ok(step);
  assert.equal(step.if, undefined);
  assert.equal(step['continue-on-error'], undefined);
  assert.equal(jobs.quality['continue-on-error'], undefined);
  assert.ok(jobs.build.needs.includes('quality'));
  assert.ok(jobs.verified.needs.includes('quality'));
  assert.ok(jobs.test.steps.some(item => item.run === 'npm run test:ci'));
  assert.ok(jobs.quality.steps.some(item => item.run === 'npm run test:stress'));
  assert.ok(jobs.quality.steps.some(item => item.if === 'always()' && item.with?.path === 'reports/'));
  assert.doesNotMatch(JSON.stringify([workflow.env,jobs.test,jobs.quality]),/secrets\.|--send-test-prompts/);
  assert.equal(pkg.scripts['test:mock:load'], 'node scripts/ci-test.cjs --mock --load');
  assert.equal(pkg.scripts['test:mock'], 'node scripts/ci-test.cjs --mock');
});

test('Mock processes receive only isolated paths and OS boot settings', () => {
  const { offlineEnv } = require('./fixtures/offline-env.cjs');
  const dir = path.resolve('synthetic-home');
  const env = offlineEnv(dir);
  for (const name of ['HOME','CODEX_HOME','USERPROFILE','XDG_CONFIG_HOME','TEMP','TMP','TMPDIR']) {
    assert.equal(env[name],dir);
    delete env[name];
  }
  assert.equal(env.PATH,path.dirname(process.execPath));
  delete env.PATH;
  if (process.platform === 'win32') delete env.SystemRoot;
  assert.deepEqual(env,{});
});

test('Offline soak is required on every build and allows longer scheduled runs', () => {
  const step=jobs.quality.steps.find(item=>item.run?.includes('npm run test:soak'));
  assert.equal(step.run,'npm run test:soak -- "$SOAK_SECONDS"');
  assert.equal(step.if,undefined);
  assert.match(step.env.SOAK_SECONDS,/schedule.*1800/);
  assert.deepEqual(workflow.on.workflow_dispatch.inputs.soak.options,['60','1800','7200']);
  assert.ok(jobs.quality['timeout-minutes']>120);
});

test('Windows installation uses the single CLI in a flat or versioned VS Code archive', t => {
  const { windowsCliScript } = require('../scripts/windows-cli.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vi cli '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const exe = path.join(dir, 'Code - Insiders.exe');
  function add(version) {
    const file = path.join(dir, version, 'resources', 'app', 'out', 'cli.js');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '');
    return file;
  }
  add('unrelated');
  assert.throws(() => windowsCliScript(exe), /found 0/);
  const flat = add('');
  assert.equal(windowsCliScript(exe), flat);
  const versioned = add('5333c1dd67');
  assert.throws(() => windowsCliScript(exe), /found 2/);
  fs.unlinkSync(flat);
  assert.equal(windowsCliScript(exe), versioned);
});

test('Release rehearsals select the extended desktop baseline without granting publication', () => {
  assert.match(workflow.env.EXTENDED, /refs\/heads\/release\/readiness/);
  for (const trigger of ['workflow_dispatch', 'schedule', 'tag']) assert.ok(workflow.env.EXTENDED.includes(trigger));
  const bridge = jobs.desktop.steps.find(step => step.with?.path === '.bridge');
  assert.equal(bridge.with.ref, '2f17edbee6db16d9a8e496e77b1193b45c160f9f');
  assert.equal(bridge.if, "runner.os == 'Linux' && env.EXTENDED == 'true'");
  assert.equal(jobs.quality.steps.find(step => step.run === 'npm run test:stress').if, "env.EXTENDED == 'true'");
  assert.doesNotMatch(jobs.release.if, /EXTENDED|readiness/);
});
