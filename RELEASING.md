# Release ViChat

**English** · [简体中文](RELEASING.zh-CN.md)

## Current state

The target repository is `shenyingge/ViChat`. Local metadata does not create it. The development ID is `localreview.codex-keys`. GitHub Releases and Marketplace uploads are independently gated and disabled by default. The source manifest keeps `private: true` to guard against accidental npm publication.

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

See [Testing](TESTING.md#hosted-regression-tests) for the desktop matrix. After a repository is created, use **Run workflow** to test CI without publishing. Require **ViChat verified** for merges and restrict version tag creation. Review downloaded SHA256SUMS against the exact tested artifacts. Keep both publication variables unset during rehearsals.

## Future publication controls

| Destination | Required controls | Files |
| --- | --- | --- |
| GitHub Release | A push of a matching version tag to the configured repository, all checks passed and repository variable `VICHAT_GITHUB_RELEASE` equal to `true` | Stable and Insiders VSIX files plus SHA256SUMS |
| Marketplace | A successful GitHub Release, `VICHAT_MARKETPLACE` equal to `true`, a registered publisher and the `marketplace` environment with secret `VSCE_PAT` | Only the tested Stable VSIX |

Only enable a destination after approval. A version tag such as `v0.42.0` must match the manifest exactly. Branch pushes, pull requests, manual runs and scheduled runs cannot publish. Insiders uses editorInsets and stays out of the Marketplace. No AI credential belongs in the workflow.

Configure deployment protection for the Marketplace environment before adding its credential. If publication fails, verify which version and files already exist before retrying. Preserve published tags. For rollback, disable publication, retain the earlier VSIX and restore from a trusted backup if necessary. Issue a new patch version for a correction.
