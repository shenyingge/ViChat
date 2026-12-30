# ViChat user guide

[Overview](README.md) · [简体中文](GUIDE.zh-CN.md)

## Try it in a local project

1. Use desktop VS Code 1.120.0 or later in the 1.x series. To build from source, see the last section.
2. Install and sign in to the [Codex CLI](https://developers.openai.com/codex/cli/). Check that `codex` is available to VS Code. You can skip this step for reading.
3. Open a local folder you trust. Run **ViChat: Open Chat on the Right** (`codexKeys.focus`) and check the working directory. Codex starts in read-only mode by default.
4. Ask “Trace the first request from the entry point to its handler. Link each step to the source using Markdown links ending in #L42 or a matching line number.”
5. Press `Esc`, then `f` and the letters beside a link. Choose a file if prompted. Return to ViChat and press `i` to continue.

With no recent chats, **Find the entry point** and **Review local changes** fill the composer with editable questions. Review the draft and choose **Send** when ready. If history is unavailable, use **Check local tools** to inspect your CLI path, then **Reload chats**.

## Choose a build

**Upgrading from the development ID** — Save drafts and finish active turns. If you used `localreview.codex-keys` before 0.42.0, install the trusted 0.42.0 build under that same ID first. Export a local backup, disable the old extension, then reload before enabling `shenyingge.vichat`. Never enable both IDs together. Restore the backup, reload again and verify history before removing the original. If necessary, disable the new extension and re-enable the old one. If you previously enabled experimental insets, update only the ViChat entry in `enable-proposed-api`.

**Regular installation** works with the Stable package in both VS Code and Insiders. The builds share the ID `shenyingge.vichat`. Install one per profile. In a trusted folder, select code and press `Ctrl+Shift+A`. The question and streaming reply appear below the last selected line. Use Reply to continue in the same thread.

**Original cards above the first selected line** use the sidebar composer, a Markdown answer card and file history inside the editor. The Marketplace build does not include the experimental adapter.

1. In VS Code Insiders, choose **Extensions: Install from VSIX…** and select the ViChat **Insiders** package. Both builds have the same ID. Installing the Stable build again replaces the adapter.
2. Run **Preferences: Configure Runtime Arguments**. Add `shenyingge.vichat` to the `enable-proposed-api` array in `argv.json`, keeping any other IDs. If the key is missing, add `"enable-proposed-api": ["shenyingge.vichat"]` inside the existing object. The extension itself never edits this file. The optional installer updates it only with `--apply`. See the [VS Code proposal guide](https://code.visualstudio.com/api/advanced-topics/using-proposed-api).
3. Fully quit all Insiders windows and restart the app. In **User Settings**, set `vichat.codeChatLocation` to `original` to require these cards. This takes priority over `vichat.inlineComposer`. Without the package or permission, ViChat explains the setup and does not switch to another UI.
4. In a trusted local file, select code and press `Ctrl+Shift+A`. Look for the sidebar-style input above the selection. Press `Enter` to submit. On the answer card, use `i` to follow up, `h` for history and `Esc` to close.

Return to `inline` for automatic placement. With this setting, turn off `vichat.inlineComposer` to keep the legacy comment and hover workflow.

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

In a native thread, use the paperclip to add, review or remove text and PDF attachments. Stop cancels a reply. Open Preview shows the answer in the panel. For the separate panel on every new conversation, set `vichat.codeChatLocation` to `panel`. Set it back to `inline` for the default placement.

Use `Alt+M` (`⌥M` on macOS) for provider and model settings. Available options depend on your CLI and account. ViChat remembers the model, reasoning effort and speed for each inline provider separately from sidebar preferences. Set `vichat.inlineProvider` to `codex` (default), `cursor`, `antigravity` or `current` to follow the sidebar. Each new question starts without sidebar messages or previous exchanges.

The default `vichat.inlineAnswerLanguage` setting (`ui`) requests an answer in the interface language. Choose `en` or `zh-CN` to request a specific language, or `auto` to match the question. Existing explicit choices are preserved. This setting only affects inline questions. Set `vichat.inlineTimeout` to 30–900 seconds (default 120). If a request fails or times out, **Copy question** copies only the question without the selection or attachments.

### Revisit an answer

Run **ViChat: File Q&A History** (`vichat.codeHistory`) from a local file. Select a question to preview the matching lines. ViChat tries to relocate the original selection after edits. An unresolved item keeps its original line number. Opening history makes no AI request.

Press Enter in the default history picker to reopen a located exchange inline. Unmatched entries remain readable in Markdown. A follow-up includes only the last successful exchange and the current code. Old attachments stay out of the follow-up. Start a new question for a separate conversation.

In ViChat cards, press `j` or `k` to move, `/` to filter the list, `Enter` to read, `h` to go back and `Esc` to close. Use `i` on a located answer to send that exchange and the current code as a follow-up without old attachments. A fresh answer supports follow-up while its card stays open even when saving is off. Click a file link or focus it with `Tab` and press `Enter` to jump to a line or range in the same editor group.

## Chat settings and approvals

- A new chat in the same window and directory reuses your last explicit model settings for that tool, when available. Changing the model, effort or speed during a reply affects the next turn, including queued messages. Steering still uses the running model. If an external CLI rejects a change, check the picker before resuming the queue.
- Choose **Preview** on a draft image to check it before sending. Use **×** to remove it. The history entry keeps the filename. Attach the original again to resend it.
- To send an image alone, attach or paste it in the sidebar, then press Enter or click Send. The selected model and client must support images. Text and PDF attachments still need a question.
- Codex starts with your configured access. New chats reuse the last mode selected in this folder until you reload the window or change the default. Reopening a saved chat does not import another chat’s approval.
- **Read-only** denies extra access without prompting. **Workspace access** allows edits in the working folder. A command outside the sandbox, additional permissions or a request for more file access can prompt you. Approving an action covers that request. Approving extra permissions covers the current turn.
- **Full access** can run commands, use the network and write outside the project. By default, approve each send or choose **Trust this chat** until you change access or reload. Cancel keeps the draft. Turning off `vichat.confirmFullAccess` skips this prompt, including for new chats that inherit full access, queued messages and steering. Review the working folder before approving.
- Other tools control their own permissions. Remembering a project mode restores that mode for the same tool and folder. A persistent CLI rule can have a wider scope.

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
