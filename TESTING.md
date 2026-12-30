# Testing ViChat

**English** · [简体中文](TESTING.zh-CN.md)

Run `npm ci --ignore-scripts` with Node.js 22.13+ or 24. The unit suite uses temporary files and local processes. No API key or provider subscription is required.

| Check | Command | Expected result |
| --- | --- | --- |
| Regression suite | `npm test` | All applicable tests pass. Only the broken symbolic link check skips on Windows. |
| Normal VSIX install | `npm run test:desktop -- stable` or `npm run test:desktop -- insiders` after packaging | On macOS or Linux a disposable test extension verifies typed inline questions, follow-ups, streamed text, cancellation, history and the optional panel without development mode or API flags. |
| Original cards | `npm run test:desktop -- insiders` | A second isolated profile grants ViChat access in a disposable argv.json. Real inset messages verify the input, answer, follow-up and history for first-line and interior selections. |
| Native fallback | `npm run smoke:stable` | The original file stays unchanged. A typed question receives an offline reply. The saved answer reopens in Markdown. |
| Desktop Insiders | `npm run smoke:insiders` | The extension activates with the proposal enabled, avoids the native comment editor and reaches the fixture. |
| Packaging | `npm run package:all` | Two VSIX files carry both languages. Only the Insiders manifest requests editorInsets. |

Run desktop checks sequentially and let each temporary test window keep focus. The launcher uses a disposable profile and generated project, with workspace trust disabled only in that test instance. A simulated CLI handles the test requests. The current launcher supports POSIX hosts and has been exercised on macOS.

## Offline AI communication

Run either command from the source directory with Node.js 22.13+ or 24. The two mock suites use Node built-ins and work without npm install, a CLI installation, an API key or a provider login.

| Scenario | `npm run test:mock` | `npm run test:mock:load` |
| --- | ---: | ---: |
| Simultaneous RPCs returned in reverse order | 384 | 3,072 |
| Pending RPCs when all three subprocesses crash | 192 | 1,536 |
| Concurrent chat streams across three providers | 12 | 36 |
| Unicode chunks in each provider's long reply | 256 | 2,048 |

The request counts span three pipes. Each simulated process confirms how many requests it has buffered before the test releases any reply. The chat test holds every stream open before it cancels a quarter of the sessions, crashes another quarter and completes the rest. These are independent scenarios. Counts describe test inputs, not throughput or the number of VS Code windows.

The tests load ViChat's actual transports and conversation classes. A launcher runs only a local Node fixture over standard input and output. Test processes receive temporary home directories and an explicit environment allowlist. The fixture rejects the synthetic credential canary if it reaches a child. Codex reader and writer processes share temporary synthetic history. Cursor and Antigravity use different ACP capability and mode profiles.

- Transport tests cover malformed lines, unknown and repeated IDs, fragmented UTF-8, late responses, timeouts and crashes.
- Chat tests cover expired sign-in, forbidden access, quota exhaustion, throttling, unavailable models and services, context limits, truncated replies, queued turns, attachments, draft recovery and reconnect without automatic replay.
- Provider checks cover Codex read-only access and writer contention, Cursor workspace trust, Antigravity thought level, ACP version and session validation, ignored cancellations and late permission decisions.

The tests shorten the 45-second request timeout and four-second cancellation fallback only while exercising those paths. They cannot verify an installed CLI's current protocol, a real login, cloud quotas, response quality or desktop rendering.

The offline matrix includes the regular scenarios. Every quality job also runs the load profile before packaging. Manual, scheduled and tag builds repeat the regular scenarios and other stateful tests ten times. Look for `reports/mock-load.xml` and `reports/mock-load.txt` in the `coverage-and-stress` artifact. A failed check blocks the release. Provider secrets are unnecessary.

### Sustained traffic

Run `npm run test:soak -- 60` for a one-minute check. Change the duration in seconds to 1800, 7200 or 28800 for 30 minutes, two hours or eight hours. The CI quality job runs for 60 seconds by default and 30 minutes weekly. Manual runs offer up to two hours. Use a local machine for eight hours.

The fixture verifies 64 reversed responses per transport per round, injects process exits, restarts channels and checks cleanup. The runner writes `reports/soak.json` with elapsed time, verified replies, process restarts, child counts, CPU time, resident memory and retained JavaScript heap after forced collection. CPU and memory measurements cover the Node test driver including the transports. They exclude VS Code, the renderer and child processes. Growth above 32 MiB fails the retained-heap check. This threshold is a regression signal, not proof that memory use is bounded indefinitely.

The desktop suite starts two separate disposable extension hosts, synchronizes them before sending synthetic prompts and verifies distinct answers. The separate session-store tests cover concurrent writes to a shared directory.

## Hosted regression tests

The [GitHub Actions workflow](.github/workflows/extension.yml) runs on branch pushes, pull requests, version tags, manual runs and Mondays at 03:17 UTC. To try the extended run without releasing, use **Actions → Build and release ViChat → Run workflow**. The recommended required check is **ViChat verified**.

| Job | Routine checks | Additional checks on release/readiness, manual runs, schedules and tags |
| --- | --- | --- |
| Offline tests | Node 22 on Ubuntu, Windows and macOS. Node 24 on Ubuntu. JUnit XML and text logs. | Same matrix. |
| Quality | Source checks, ESLint, actionlint, offline AI load and soak tests, coverage and an npm audit gate for high or critical advisories. | Ten runs of the conversation, session, Codex and ACP suites. |
| Sidebar | Chromium exercises 360 combinations of locale, width, access level, generation status and model availability. It also checks drafts and reconnect behavior. | Same suite. |
| Build | Package both variants once, validate the manifests, release tag, ZIP structure and file exclusions, and compute SHA-256 checksums. | Same checks. |
| Desktop | Install both VSIX variants on Ubuntu and Windows and Stable on macOS. On Ubuntu, run the installed files in disposable VS Code hosts with local simulated CLIs. | On Ubuntu, test the Chinese UI, old-ID migration, the minimum supported Stable release and binary upgrade, rollback and reinstallation if a previous release exists. |

The desktop job downloads VS Code using the [VS Code test tooling](https://code.visualstudio.com/api/working-with-extensions/testing-extension) and uses [Xvfb for headless Linux](https://code.visualstudio.com/api/working-with-extensions/continuous-integration). Downloads and npm audit need network access. No job sends AI prompts or needs an AI account. Live provider tests below remain opt-in. Windows uses Node to launch simulated processes and skips the broken symbolic link check. Run `VICHAT_TEST_NODE_FIXTURES=1 npm test` on a POSIX host to exercise that launch method.

### Reproduce checks locally

Start with Node 22.13+ or 24 and a clean `dist` directory. Use macOS or Linux with unzip for packaging checks.

```sh
npm ci --ignore-scripts
npx playwright install chromium
npm run check:all
npm run test:stress
npm run test:desktop -- stable
npm run test:desktop -- insiders --zh
npm run test:desktop -- stable --minimum
```

Use `--local` for installed macOS apps or set `VICHAT_TEST_EXECUTABLE` to an absolute desktop executable with `--local`. Add `--previous=/absolute/path/to/older.vsix` with a trusted older build of the same variant to check the installation cycle. Use `--install-only` on Windows. The CLI installation cycle checks versions and files. The separate restore checks seed synthetic legacy data and check restricted mode, previous replies and no automatic resubmission. Neither requires a personal VS Code profile.

`npm run check:all` runs source checks, lint, unit and load tests, coverage, browser checks, packaging and package verification. Run `npm audit --audit-level=high` and `actionlint .github/workflows/extension.yml` separately. The Node coverage gate applies to root and `src` JavaScript modules loaded by the unit suite. It requires 75% of lines, 65% of branches and 65% of functions. Unloaded modules, Webviews and separate VS Code processes are outside that percentage.

Open the failing job first. Test artifacts are retained for seven days and include reports when available, plus a screenshot if a browser assertion fails. The package artifact is retained for 14 days. A package artifact can exist before desktop validation finishes. Wait for **ViChat verified** before using it.

## Extension ID migration

On extended Linux runs, a second checkout pins the 0.42.0 source at `2f17edbee6db16d9a8e496e77b1193b45c160f9f`. To repeat locally add `--bridge=/absolute/path/to/trusted/0.42.0/source` to the desktop command. The test runs code from that directory. Verify its revision first.

A disposable development entry point launches each version separately against the same disk-backed VS Code profile. It checks export, import, reload, rollback and return, including preference persistence, the local answer store, exclusion of grants and no automatic prompt. Dialog behavior is tested separately. A separate Restricted Mode run leaves Workspace Trust enabled and verifies that the reader starts without chat or backup commands.

## Display languages

Desktop checks use English by default. To test Simplified Chinese, set `VICHAT_TEST_ZH_PACK` to the absolute path of an existing VS Code `languagepacks.json` file referencing the installed Simplified Chinese language pack. Run both desktop checks again. They verify the actual host language, command titles, localized prompts and model labels restored from settings.

## Live two-window check on macOS

Run `node scripts/live.cjs --send-test-prompts` with desktop VS Code, Insiders and a signed-in Codex CLI. Append `--both-insiders` to launch two Insiders windows. Set the language pack variable above to use Chinese in window B. Each run sends **three real prompts** using the current CLI account and consumes quota. The test creates two chats and attempts to archive them on completion. It uses a generated project and two temporary profiles. It calls the extension conversation and transport code directly in the two hosts.

Each window evaluates a different expression. A second writer must be rejected with the unsent draft and attachment intact. Once the first writer releases the chat, window B must resume it and answer a follow-up using the previous result. Window A checks that ten history refreshes preserve exactly two distinct turns. The live test is excluded from `npm test` and the VSIX.

### Antigravity and Cursor

Run one command at a time with the corresponding CLI installed and signed in. Each command sends **four live prompts** using account quota. Test sessions may remain in the CLI history.

```sh
node scripts/live.cjs --send-test-prompts --provider=antigravity --both-insiders
node scripts/live.cjs --send-test-prompts --provider=cursor --both-insiders
```

Each window uses a separate generated project. Window A switches models, restores the original, changes reasoning when available, reads a text attachment, reconnects and follows up. Window B reads a random number from a file and queues a follow-up. Both verify exact results and unchanged source files. The test denies tool approval requests and only accepts Cursor workspace trust for the generated project.

## 0.41.0 session regression checks

Run `npm test` to check two processes writing 160 records into shared storage, the 250-entry limit, interrupted writes, damaged metadata, legacy reads, stale dialogs and late history responses. The staging tests compare every JavaScript file under `src` with each prepared extension. The release check verifies the same paths inside both archives.

For a desktop test without AI credentials, run each command separately. Switch `insiders` to `stable` to test the other build.

```sh
node scripts/smoke.cjs insiders --restore=cursor
node scripts/smoke.cjs insiders --restore=antigravity
```

These tests seed a legacy session and a high-access project preference in an isolated profile. They verify restricted mode, the previous answer, zero automatic prompts, one explicit follow-up and an unchanged legacy index. The live ACP runs above now use two separate profiles with one temporary shared session index. Each window must be able to read both records after sending. They use different projects and different chats.

For rollback testing, retain the same profile, project path and extension ID. Record a sample file answer and an ACP chat in 0.40. Upgrade to 0.41, add a turn, then return to 0.40. Verify the previous file answer and old index. Upgrade again to verify the updated session metadata. Only use synthetic content and an isolated test profile.

## 0.40.0 verification on macOS

Stable 1.141.0 and Insiders 1.143.0 passed offline English and Simplified Chinese desktop checks. Live tests used two Insiders extension hosts with different languages and called ViChat's conversation code directly. Separate local probes used the same code for streaming cancellation, controlled edits and media. These checks do not automate every UI interaction.

| CLI | Live results | Scope |
| --- | --- | --- |
| Antigravity 1.6.4 | Text, project read, queue, resume, stop, PNG and PDF, quota, allow once and deny edit passed. | Found 8 models and 4 reasoning levels. Verified model and reasoning changes and restoration. Tested Plan and Default. No Auto or Accept Edits run. |
| Cursor 2026.10.22-27dcf5f | Text, project read, queue, resume, stop and edit passed. Quota returned three times in a row after the fix. | First Auto response passed PDF but failed the image check. Auto and Composer 2.5 both passed the same combined input on retry. Cause unresolved. Tested Ask and Agent. Plan and fast settings were checked separately. |
| Codex 0.166.0 | Concurrent replies, competing writer protection, draft and attachment recovery, resume, ten history refreshes, stop, edit, PNG and PDF passed. | Only Codex was tested with two writers targeting the same thread. |

The PDF probe used locally extracted text and a PNG in one turn. All edits targeted a temporary sample file. Only Antigravity requested explicit edit approval in the tested modes. A denial left the file unchanged and displayed the permission notice on retest. Model discovery and setting changes do not verify every model. Offline subprocess fixtures cover interrupted streams, idle exits, unsupported images, mismatched configuration and invalid approvals. Live account outages, long-duration load, other operating systems and Marketplace deployment remain unverified.

## Regression targets

- **Sending and stopping** — Cover cancellation before and after dispatch, duplicate stops, interruption failure, late acknowledgements and stale turn IDs. No automatic replay after uncertain delivery.
- **Data integrity** — Preserve queued questions and attachments on failure. Verify history relocation, damaged records, cancellation and deletion confirmation.
- **Permissions** — Check user-only settings, fresh approval for each elevated question and invalidation after a context change.
- **Process isolation** — Close a shared reader and an individual writer separately. Verify that other active writers survive.
- **Release artifacts** — Check both build variants, version parity across languages and exclusion of test scripts.

## Before a public release

Use a disposable project to check real model replies, permission dialogs, attachment handling, streaming cancellation and two-window editing with each supported provider. Inspect the installed VSIX after upgrading an existing profile. Verify additional platforms, the minimum supported VS Code version and the Marketplace listing separately. The offline tests do not establish provider compatibility or store approval.

## 0.39.0 verification on macOS

- Loaded 1,200 synthetic turns in 200 pages. One hundred background polls with no new data produced no further redraws. Adding and removing a turn preserved the original order.
- Terminated a local CLI fixture after a streamed text delta. Checked partial text, draft recovery, paused follow-ups and reconnect without replay. This simulates a process exit, not a provider outage.
- Ran Chromium checks on the sidebar with a simulated VS Code bridge at 15 widths from 220 to 540 pixels, two locales, three access levels and all combinations of busy and model-error states. Checked the model label, access label, send button and horizontal overflow across 360 combinations.
- Verified three real Codex replies in two separate Insiders hosts, including a contested writer, reconnect with no extra turn, a follow-up and ten history refreshes. A separate Cursor Ask request about a synthetic JavaScript expression returned the expected result. Antigravity was not tested against a live account.
- Local release checks cannot verify hosted runner permissions or store acceptance.

## 0.38.0 verification on macOS

The 38 offline tests passed. VS Code 1.141.0 and Insiders 1.143.0-insider each passed the English and Simplified Chinese host checks. A separate DOM check loaded the sidebar scripts, rendered a sample exchange and opened the model picker in English and Simplified Chinese. A German locale fell back to English.

| Real Codex runs | Observed result |
| --- | --- |
| Stable and Insiders | Two concurrent numeric prompts returned different expected values. A competing writer was rejected. The second window resumed the first chat and computed the next value. |
| Two Insiders windows | Both JavaScript expressions were evaluated correctly. A blocked send preserved the draft and attachment. The follow-up used the other window’s answer. |
| Both runs | Six replies in total, each verified in approximately 7–12 seconds. Each run ended with ten history refreshes, two distinct turns and no duplicate entries. |

These were short functional checks through the extension host. They did not exercise long-running sessions, the live sidebar click path, real attachment upload, or live Cursor and Antigravity accounts.
