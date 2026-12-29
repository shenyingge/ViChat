# ViChat

**English** · [简体中文](README.zh-CN.md)

<!-- repository-only -->
[Contribute](CONTRIBUTING.md) · [Test](TESTING.md) · [Release guide](RELEASING.md) · [Changes](CHANGELOG.md) · [MIT license](LICENSE)
<!-- end-repository-only -->

ViChat is a keyboard-driven chat interface for AI coding tools in VS Code and VS Code Insiders. Ask about code in the sidebar, jump from a reply to the exact lines in your editor, then return to the same conversation. ViChat keeps the chat’s working directory when you open a file in another project.

ViChat currently supports **Codex, Cursor and Antigravity (agy)** through their local command-line clients. Support for more AI coding tools is planned. The built-in reader works without an AI client.

ViChat follows the VS Code display language. The interface defaults to English and uses Simplified Chinese in Chinese locales. Run **Configure Display Language** in the Command Palette and restart VS Code when prompted. Command IDs and saved shortcuts stay the same.

Changing the interface language leaves chat messages, saved answers and text supplied by external tools in their original language.

![The English sidebar shows a sample answer with clickable source lines and a TypeScript query.](docs/images/sidebar.en.png)

*The ViChat sidebar rendering an offline example. No provider account was used.*

**Install Stable** — In the Extensions view, search for `@id:shenyingge.vichat` after the Marketplace release. For a downloaded package, choose **Install from VSIX…**. Use one local client for chat. The reader works without a login. Provider charges and data policies apply.

[Data and privacy](PRIVACY.md) · [Report a security issue](SECURITY.md)

<!-- repository-only -->
**Try the communication tests without signing in.** With Node.js 22.13+ or 24, run `node scripts/ci-test.cjs --mock` in the source directory. It needs no installed dependencies. For an editor trial, build a VSIX below. The reader works without an AI service.
<!-- end-repository-only -->

## Try it in a local project

1. Use desktop VS Code 1.120.0 or later in the 1.x series. To build from source, see the last section.
2. Install and sign in to the [Codex CLI](https://developers.openai.com/codex/cli/). Check that `codex` is available to VS Code. You can skip this step for reading.
3. Open a local folder you trust. Run **ViChat: Open Chat on the Right** (`codexKeys.focus`) and check the working directory. Codex starts in read-only mode by default.
4. Ask “Trace the first request from the entry point to its handler. Link each step to the source using Markdown links ending in #L42 or a matching line number.”
5. Press `Esc`, then `f` and the letters beside a link. Choose a file if prompted. Return to ViChat and press `i` to continue.

With no recent chats, **Find the entry point** and **Review local changes** fill the composer with editable questions. Review the draft and choose **Send** when ready. If history is unavailable, use **Check local tools** to inspect your CLI path, then **Reload chats**.

### Choose a build

**Upgrading from the development ID** — Save drafts and finish active turns. If you used `localreview.codex-keys` before 0.42.0, install the trusted 0.42.0 build under that same ID first. Export a local backup, disable the old extension, then reload before enabling `shenyingge.vichat`. Never enable both IDs together. Restore the backup, reload again and verify history before removing the original. If necessary, disable the new extension and re-enable the old one. In Insiders update only the ViChat entry in `enable-proposed-api`.

| Feature | Stable | Insiders |
| --- | --- | --- |
| Sidebar chat, file links, Vim navigation | Yes | Yes |
| Ask about code | Native comment editor | Inline composer with text and PDF attachments when enabled |
| Answer and file history | Hover, picker and Markdown document | Inline cards, code preview and follow-up when enabled |
| Experimental API | None | Requires the editorInsets proposal for cards |

The two packages share the extension ID `shenyingge.vichat`. Install one per profile. Installing the stable build in Insiders still uses the native UI. For the experimental build, install the Insiders VSIX, add the extension ID to the `enable-proposed-api` array in **Preferences: Configure Runtime Arguments**, then quit and restart Insiders. See the [VS Code proposal guide](https://code.visualstudio.com/api/advanced-topics/using-proposed-api). Keep any existing entries. Turn off `vichat.inlineComposer` to use native input while keeping supported answer cards.

## Check the local tools

Install and sign in to your chosen client in a terminal. Codex uses `codex app-server`, Cursor needs an ACP-capable `cursor-agent`, and Antigravity uses `agy acp`. If a client is missing, set its machine path below and reload. Keep tokens out of these settings.

Automated communication tests for this version use local simulators. Available models, image support, tool permissions and quotas depend on the installed CLI and account.

Run **ViChat: Check Local Tools** (`vichat.checkTools`) in the Command Palette. The picker shows which executable ViChat found. Select an entry to open its path setting. This check reads file information only. It does not run the tool, check credentials or send a prompt.

| Client | User setting | Automatic discovery |
| --- | --- | --- |
| Codex | `vichat.codexPath` | VS Code’s PATH, then common local install directories |
| Cursor | `vichat.cursorPath` | `~/.local/bin/cursor-agent`, then PATH and common install directories |
| Antigravity | `vichat.antigravityPath` | `~/.local/bin/agy`, then PATH and common install directories |

If the terminal and VS Code find different versions, enter the absolute executable path without arguments. Paths beginning with `~/` are supported. An invalid explicit path stops startup for that client. Reload the window to restart existing connections. These settings are local to the machine.

For [Antigravity CLI](https://antigravity.google/docs/cli/reference/), check `agy --version`, `agy acp --help` and `agy login --status` in a terminal. Run `agy login` if needed. If a previous shortcut points to a removed editor, set `vichat.antigravityPath` to the working CLI executable.

## Ask about a selection

Select one continuous range of up to 24,000 characters and press `Ctrl+Shift+A` (`vichat.explain`). With no selection, ViChat uses the current line. Press `Enter` to ask, `Shift+Enter` for a newline or `Esc` to cancel. An empty question asks for an explanation. They go directly to your chosen agent and do not post a review comment.

Use `Alt+M` (`⌥M` on macOS) for provider and model settings. Available options depend on your CLI and account. ViChat remembers the model, reasoning effort and speed for each inline provider separately from sidebar preferences. Set `vichat.inlineProvider` to `codex` (default), `cursor`, `antigravity` or `current` to follow the sidebar. Each new question starts without sidebar messages or previous exchanges.

The default `vichat.inlineAnswerLanguage` setting (`ui`) requests an answer in the interface language. Choose `en` or `zh-CN` to request a specific language, or `auto` to match the question. Existing explicit choices are preserved. This setting only affects inline questions. Set `vichat.inlineTimeout` to 30–900 seconds (default 120). If a request fails or times out, **Copy question** copies only the question without the selection or attachments.

### Revisit an answer

Run **ViChat: File Q&A History** (`vichat.codeHistory`) from a local file. Select a question to preview the matching lines. ViChat tries to relocate the original selection after edits. An unresolved item keeps its original line number. Opening history makes no AI request.

In the stable history picker, press Enter to read an answer or use the reply button beside a located selection to follow up. Only that exchange and the current code accompany the new question. Old attachments stay out of the follow-up.

In Insiders cards, press `j` or `k` to move, `/` to filter the list, `Enter` to read, `h` to go back and `Esc` to close. Use `i` on a located answer to send that exchange and the current code as a follow-up without old attachments. A fresh answer supports follow-up while its card stays open even when saving is off. Click a file link or focus it with `Tab` and press `Enter` to jump to a line or range in the same editor group.

### Permissions and local history

| User setting | Default | Effect |
| --- | --- | --- |
| `vichat.inlineAccess` | `read` | Codex read-only, Cursor Ask or Antigravity Plan. Full access requires confirmation for each question. |
| `vichat.defaultAccess` | `read` | Initial Codex sidebar access. Project write mode permits edits inside the working directory. |
| `vichat.confirmFullAccess` | `true` | Ask before sending with full access in the Codex sidebar. A conversation can remember permission. |
| `vichat.saveCodeHistory` | `true` | Keep up to 100 successful inline exchanges per file locally. Turning this off stops new saves. |

**Full access can run commands, use the network and edit files outside the project.** Check the agent and directory before approving. A confirmed inline request may grant further one-time CLI permissions automatically. Inline access changes apply to that question. Sidebar permissions are independent. Existing explicit user preferences survive upgrades. Workspace settings cannot change the three access settings above. Restricted Mode only enables reading features.

Saved questions and answers are plain text and may contain sensitive code. ViChat stores timestamps, provider, positions and selection hashes in extension storage. It does not save a separate copy of the selection or attachments. Records are keyed by file URI and do not follow renames. Use `vichat.deleteCodeHistory` from the Command Palette to select and confirm removal of local answers for the current file. This does not erase provider history.

## Navigate without leaving the keyboard

| Key | In the sidebar |
| --- | --- |
| `Esc` / `i` | Read / resume typing |
| `j`, `k` / `d`, `u` | Scroll / page down or up |
| `gg` / `G` | Go to the beginning / follow the latest reply |
| `f` + letters | Open a visible link |
| `gf` / `gd` | Open a local source reference |
| `Ctrl+Tab` | Switch chats, including while typing. Hold Ctrl to cycle, add Shift to reverse, release to switch or press Esc to cancel. |
| `Space Space` / `Space h` | Switch recent chats / search history |
| `Space p` / `a` | Choose a project / an agent |
| `?` | Find shortcuts or open settings |

In **Keyboard Shortcuts**, search for `vichat.bind.`. Keep the existing When clauses. The last matching shortcut in the local profile wins. Reading supports single letters, two-letter sequences and Space sequences. Shared preview motions use single letters. Use Shift for uppercase. The inset composer supports Alt plus a letter for settings and Enter, Ctrl+Enter or Cmd+Enter for sending. Search for `vichat.reading` to customize scrolling and recent chats.

With VSCode Neovim, map `<leader>aq` to `vichat.explain` in normal and visual modes and `<leader>ah` to `vichat.codeHistory` in normal mode. Dynamic mappings require a Neovim setup that reads `vichat.editorKeys` and defines `ViChatReloadKeys`. Record just the letters following Space. Static mappings do not reload automatically.

### Read documents and compare commits

Open **Markdown: Open Preview to the Side**. Use `/` to search, `n` and `N` for matches, `f` for links and `Space m` to return to source. Use `Ctrl+W h/l` to switch panes. Run `vichat.reader.open` for static HTML or `vichat.reader.clipboard` to read a Markdown snapshot. Clipboard reading is explicit and sends nothing to an agent. In a read-only multi-file diff with the file list enabled, use `Esc`, then `j/k` and `Enter` to browse files.

Use these Markdown link destinations with real local commit hashes of 7–40 hexadecimal characters. The first compares an open repository, the second a single file. Use the new path for renames and the old path for deletions. The comparison excludes uncommitted changes and leaves your branch in place.

```text
/work/app#diff=123abcd..456def0
/work/app/src/My%20File.ts#diff=123abcd..456def0
```

### Work across windows

Independent chats can run in different windows. ViChat releases a Codex conversation for another writer after each turn. When a conversation is busy, keep the draft and attachments, retry later or create a copy. ViChat will not take ownership or resend automatically.

When `vichat.restoreLastChat` is enabled, opening the sidebar can reconnect the last Cursor or Antigravity chat if its folder matches a trusted local workspace root. Cursor starts in Ask or Plan and Antigravity starts in Plan. Automatic recovery never sends a question. Open other chats manually from history.

ViChat lists up to 250 recent Cursor and Antigravity sessions. The local index stores identifiers, folder, title, model choices and timestamps. Titles can contain part of the question. Version 0.41 reads the old index and saves updates separately. Downgrading to 0.40 shows the old index. Reinstall 0.41 to see new entries again.

The return arrow retrieves queued text. During generation it attempts to stop and recover the question and its attachments. The pencil retrieves just the latest question text. With supported Codex sessions, confirming withdrawal removes the last turn across windows. It cannot undo edits, commands or external actions. Reattach files before resending.

Stopping during connection setup restores the unsent draft and attachments. Stopping a turn pauses its queue. If the model is unavailable or sending fails, review the retained messages, active model and thread history before sending manually. Losing the history connection leaves independent writers running.

If Codex disconnects mid-turn, expand **Interrupted reply** to read any text received in this window. ViChat pauses queued messages and keeps the question and attachments in memory. Choose **Reconnect** to refresh the conversation. Check the latest turn before sending anything again. Reconnection never submits a prompt. Copy any unsaved text you need before closing the window.

### Local backup and restore

1. Finish pending chats and close other ViChat windows. In a trusted window run **ViChat: Export Local Backup**. Choose a new private file outside the project on a local disk that supports hard links.
2. Keep the original installation and profile until you verify the result. To migrate across extension IDs, export while the old ID is still installed and restore with the new one. Both builds must support these commands.
3. Run **ViChat: Restore Local Backup** on the same machine. Select only a backup you created. Reload the window after the import. Verify your saved answers on the original file paths and check the session list before removing the old build.

Backups are **unencrypted** and limited to 64 MiB. They contain the visible ACP session index (up to 250 entries), saved inline questions and answers, folder lists and model preferences. The checksum detects accidental changes. It cannot establish who created a backup. Do not share it or commit it.

Provider transcripts, sign-in data, CLI settings, permission grants, workspace navigation, open drafts and pending files remain outside the backup. Your local CLIs must still have the corresponding sessions. Restore skips existing records and preference keys. A matching preference list is kept as a whole. If the combined session count exceeds 250, restore stops before writing. After an interrupted import, run it again to add missing records. A backup does not relocate file paths or migrate CLI accounts.

## Requirements and privacy

- Chat requires a compatible CLI, account and network connection. ViChat uses `codex app-server`. Optional ACP clients are expected at `~/.local/bin/cursor-agent` and `~/.local/bin/agy`. Cursor quota lookup uses `/usr/bin/python3` and the CLI’s `/usage` in an empty temporary directory.
- Clients may send prompts, attachments, extracted PDF text and workspace context to their providers. Their retention policies, quotas and charges apply. No subscription is included. CLIs manage their own credentials and conversations. ViChat stores project references, session IDs and preferences locally. Save drafts before updating. Opening local HTML in a browser can execute page scripts.
- The extension targets local desktop folders on macOS. Windows CLI paths, Linux and remote workspaces are unverified. Virtual workspaces are unsupported. Neovim and the official Codex extension are optional.
- ViChat is independent of the named providers. See `THIRD_PARTY_NOTICES.txt` for bundled component notices.

## Build from source

Use Node.js 22.13+ or 24 and npm. Run these commands at the repository root.

```sh
npm ci --ignore-scripts
npm run verify:source
npm run test:ci
npm run package:all
```

The two VSIX files appear in `dist/`. Run `npm run package:stable` or `npm run package:insiders` for a single build. Packaging uses temporary directories and leaves the source manifest unchanged. These commands do not publish the extension.

Run `npm run smoke:stable` and `npm run smoke:insiders` separately with their respective VS Code desktop applications installed. Keep the temporary test window focused. These checks use an isolated profile, a sample file and a simulated CLI. No AI account is needed.
