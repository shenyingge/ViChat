'use strict';
const assert = require('node:assert/strict');
const { checkVersion } = require('./check-release.cjs');
const { checkIdentity } = require('./check-source.cjs');
const manifest = require('../package.json');

// Bind the release to a single reviewed commit, so stale switches cannot ship a future version.
function checkTarget(env, pkg = manifest) {
  assert.equal(env.GITHUB_EVENT_NAME, 'push');
  assert.equal(env.GITHUB_REF_TYPE, 'tag');
  assert.equal(env.GITHUB_REPOSITORY, 'shenyingge/ViChat');
  assert.equal(env.REPOSITORY_VISIBILITY, 'public');
  assert.equal(env.RELEASE_ENABLED, 'true');
  assert.ok(['', 'false', 'true'].includes(env.MARKETPLACE_ENABLED));
  assert.match(env.GITHUB_SHA, /^[a-f0-9]{40}$/);
  assert.equal(env.APPROVED_SHA, env.GITHUB_SHA, 'Commit has not been approved for release');
  assert.equal(env.MAIN_SHA, env.GITHUB_SHA, 'Tag must point to the current main commit');
  assert.equal(env.GITHUB_REF, 'refs/tags/v' + pkg.version);
  assert.equal(env.GITHUB_REF_NAME, 'v' + pkg.version);
  checkIdentity(pkg, env.GITHUB_REPOSITORY);
  checkVersion(pkg, env.GITHUB_REF_NAME, true);
}

if (require.main === module) {
  checkTarget(process.env);
  console.log('Release repository, approved revision, version and extension identity verified.');
}
module.exports = { checkTarget };
