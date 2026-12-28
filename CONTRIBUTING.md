# Contributing to ViChat

**English** · [简体中文](CONTRIBUTING.zh-CN.md)

A small, reproducible change is the easiest to review. For sensitive reports, follow [Security](SECURITY.md) before sharing any details.

## Start without an AI account

Use Node.js 22.13+ or 24. From the repository root, run the offline mock suite first. It needs no npm installation or AI CLI.

```sh
node scripts/ci-test.cjs --mock
npm ci --ignore-scripts
npm run verify:source
npm run lint
npm run test:ci
```

The first command uses synthetic prompts, local Node processes and temporary homes. Installing dependencies can access the npm registry. Do not run the optional live scripts for a routine contribution. Opening your everyday VS Code profile can expose your own sessions. Use disposable fixtures for testing.

## Where changes belong

| Area | Files | What to verify |
| --- | --- | --- |
| Conversations | `src/chat/`, `conversation.js`, `remote.js` | Drafts, queues and interrupted responses survive navigation. |
| Providers | `src/providers/`, `codex.js`, `acp.js` | Requests settle once. Cancellation and permission decisions stay in the originating session. |
| History | `src/sessions/`, `inline-store.js` | Test old records, repeated import, failed writes and rollback with synthetic data. |
| Interface | `media/`, `chat.html`, `l10n/`, `package.nls*.json` | Verify both languages, keyboard controls, dark and light themes and narrow widths. |
| Distribution | `scripts/`, `.github/` | Inspect both packages and verify that only Insiders requests editorInsets. |

## Before requesting review

- Write code, logs, identifiers and comments in English. Keep translations in the corresponding language resources. Update the English guide first and the Simplified Chinese companion in the same change.
- Add a test that demonstrates the reported symptom. Describe the expected behavior and how to reproduce it with invented project names and data.
- Run `npm run test:mock:load` for transport changes. For interface changes, install Chromium with `npx playwright install chromium`, then run `npm run test:ui`. Use `npm run docs:preview` to refresh the README images when the visible interface changes.
- Run `npm run check:all` on macOS or Linux with Chromium and unzip. See [Testing](TESTING.md) for desktop checks, coverage and longer runs. List anything you could not check.
- Keep credentials, backups, generated VSIX files and real chat histories out of the change. Review new bundled dependencies and include their notices. See [Privacy](PRIVACY.md).

## Working together

Discuss behavior and evidence. Make room for questions in English or Chinese. Avoid personal attacks, harassment and sharing other people's information. Maintainers may remove unsafe material or close disruptive discussions. Use a private maintainer contact for sensitive concerns.
