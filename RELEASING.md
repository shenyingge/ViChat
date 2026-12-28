# Release ViChat

**English** · [简体中文](RELEASING.zh-CN.md)

## Current state

The candidate ID is `shenyingge.vichat`. The development bridge is `localreview.codex-keys` 0.42.0 from commit `2f17edbee6db16d9a8e496e77b1193b45c160f9f`. Keep both builds and their checksums for existing users. Source `private: true` prevents npm publication. GitHub and Marketplace publication are off by default.

## Prepare the source

1. Confirm the repository owner, name, MIT license and copyright line. Review ownership of the icon, screenshots and bundled code. Keep [third-party notices](THIRD_PARTY_NOTICES.txt) and the [JSON parser license](vendor/jsonc-parser/LICENSE.md).
2. Check [Security](SECURITY.md) and [Privacy](PRIVACY.md). Arrange a private reporting channel before inviting reports. Review repository history, generated artifacts, local paths, personal identifiers, credentials and backup files before making any repository public.
3. Choose a registered Marketplace publisher separately from the GitHub owner. Change the extension ID only after testing export and restore across IDs. Update both README files and the Insiders runtime arguments. A new ID uses separate extension storage. Keep the original installation until the saved answers, session references and preferences have been checked.
4. Match the version in `package.json`, `package-lock.json` and both changelogs. Run the local checks below. Inspect both archives. Rehearse installation, downgrade and reinstallation with a trusted previous VSIX and disposable data.

## Verify without publishing

```sh
npm ci --ignore-scripts
npm run verify:source
npx playwright install chromium
npm run check:all
npm run test:stress
npm run test:soak -- 60
```

See [Testing](TESTING.md#hosted-regression-tests) for the desktop matrix. Use **Run workflow** to test CI without publishing. Require **ViChat verified** for merges and restrict version tag creation. Review downloaded SHA256SUMS against the exact tested artifacts. Keep all three release variables unset during rehearsals.

## Controlled publication

1. Verify the publisher account and extension name. Review [Trusted Publishing](https://code.visualstudio.com/api/working-with-extensions/publishing-extension). Bind the OIDC policy to owner `shenyingge`, repository `ViChat`, workflow `extension.yml` and environment `marketplace`. Protect both `github-release` and `marketplace` with deployment rules for approved version tags. Only the store job can request an identity token. No long-lived Marketplace secret or AI login is needed.
2. Keep the repository private during rehearsals. After separate approval to make the source public, verify protections and the private reporting channel. Confirm a fresh extended run on main, its artifacts and the SHA-256 checksums. Test the installer in a clean profile.
3. Only after release approval set `VICHAT_RELEASE_SHA` to the exact reviewed main commit and `VICHAT_GITHUB_RELEASE` to `true`. Set `VICHAT_MARKETPLACE` to `true` only when the Stable store upload is also approved. Push the matching version tag from that commit. Never use a test tag for rehearsal. Branches, PRs, schedules and manual verification runs cannot publish.
4. The build checks the public destination, approved revision, current main, tag, publisher, extension name and both packages before the first release write. GitHub receives both VSIX variants and SHA256SUMS. Only Stable goes to Marketplace after GitHub succeeds. Verify both remote destinations and clear the release variables.

If the GitHub Release already exists, stop and compare the remote artifacts and version. Never overwrite the tag or republish an existing version. If the store failed after GitHub succeeded, retry only the failed store job with the same verified artifacts after checking its status and renewing approval. If artifacts have expired, investigate before preparing a new patch. Retain the previous installer and a private backup for rollback.
