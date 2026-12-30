# ViChat release notes

**English** · [简体中文](CHANGELOG.zh-CN.md)

## 0.44.1

- Set `vichat.codeChatLocation` to `original` to require the original Insiders cards above the selection. Missing permissions or an incompatible build now show setup guidance in this mode.

## 0.44.0

- Ask, stream answers and follow up below the selected code by default, without experimental APIs. Attach files, stop a reply or reopen an answer from file history.
- Choose inline or panel placement with `vichat.codeChatLocation`. Keep custom cards on authorized Insiders builds, the legacy mode, existing history and model preferences.

## 0.43.3

- Open the ViChat composer, answer cards and file history in the panel after a normal install of either VSIX. Select code and press `Ctrl+Shift+A`.
- Keep between-line placement when VS Code Insiders grants editorInsets. Keep the native comment form available through `vichat.inlineComposer`.
- Check installed packages in a regular desktop window with no experimental API flags.

## 0.43.2

- Restore Antigravity Plan messages, image attachments and interrupted turns as separate entries. Keep the saved mode while loading model settings.
- Recover model names, timing, stops and denied requests for up to 32 recent matching ACP turns.
- Preview images before sending. Keep the draft visible while picking a model and show reasoning depth, queued messages and pending settings in narrow sidebars.
- Clarify which editor content is attached and how to use single-letter shortcuts.

## 0.43.1

- Reuse model choices and Codex access mode in new chats in the same folder and window. Approvals stay with the original chat.
- Change model settings while receiving a reply. The next message uses the new settings.
- Send an image without typing a question when the client and model support images.
- Explain approval scope in prompts and move advanced instructions into a separate guide.

## 0.43.0

- Move to `shenyingge.vichat`. Export from the old ID before switching. See the migration note under the build options.
- Reject pending approvals after a project directory or trust change.
- Verify bundled assets and notices, Restricted Mode and cross-ID migration in a persistent profile.

## 0.42.0

- Export and restore local ViChat data from a trusted window, preserving existing entries and excluding permission grants.
- Share RPC cleanup and provider setup across Codex, Cursor and Antigravity. Give released writers time to flush history and terminate stalled child processes.
- Separate answer rendering, composer input and stream scheduling. Limit the number of cached scroll positions.
- Verify two concurrent desktop hosts and add sustained traffic, attachment and long-history regression tests.

## 0.41.0

- Separate extension activation, history queries, permission prompts, remote options, view updates and startup recovery.
- Preserve the old session index and commit each Cursor or Antigravity update separately so independent writers can share storage.
- Restore the last supported ACP session in a restricted mode for trusted matching workspace roots.
- Check nested source files in both packages and test concurrent writers, interrupted saves and desktop startup.

## 0.40.0

- Show a permission notice when an ACP edit is declined and the agent sends no reply. Handle invalid approval choices and callback failures safely.
- Show Retry after an idle disconnect. Verify ACP model and setting selections before saving them.
- Fix a macOS startup timing issue in Cursor quota lookup.
- Add opt-in two-window tests for Antigravity and Cursor and offline tests for disconnections, permissions, attachments and quota isolation.

## 0.39.0

- Add editable starter questions and separate feedback for loading, empty and unavailable chat history.
- Keep the model and action buttons visible in narrow sidebars.
- Preserve interrupted Codex text and block accidental replay until the conversation is checked. Keep unsent drafts and attachments in memory.
- Avoid redrawing unchanged history during background polls. Detect repeated pagination cursors.
- Build and check both VSIX packages in GitHub Actions. Publish tagged releases with optional stable-only Marketplace deployment.

## 0.38.0

- Follow the VS Code display language across commands, settings, the sidebar, inline questions, history, permissions and reading shortcuts. Default to English and use Simplified Chinese for Chinese locales.
- Request inline answers in the interface language by default. Keep explicit language preferences and refresh model option labels when switching languages.
- Add translation coverage checks and an opt-in, two-window Codex test for concurrent chats, writer conflicts, draft recovery and cross-window follow-ups.

## 0.37.0

- Restore unsent drafts and attachments on stop, avoid repeated interrupts, preserve failed queued prompts and isolate history reads from active writers.
- Check local tools and set individual CLI paths. Handle incomplete model metadata and repeated pages.
- Follow up from the stable history picker. Choose the answer language and timeout, with a copy action on failure.
- Skip corrupt local records, reduce selection lookup work and add offline transport and extension host tests.

- Build stable and Insiders packages separately. The stable package uses native comments, hovers and a history picker.
- Default inline questions to restricted access. Confirm full access for each question, including when a previous user setting requests it.
- Limit sidebar access defaults and confirmation settings to user settings. Existing workspace overrides no longer apply.
- Select and delete local answers for the active file with `vichat.deleteCodeHistory`.
- Include English and Simplified Chinese guides and release notes in both packages.

## 0.36.0

- Open Markdown file links from fresh inline answers and saved history in the same editor group. Navigate to single lines and select referenced ranges, including paths with spaces.

## 0.35.0

- Show fresh answers and history in the same inline card, with follow-up support even when saving is disabled.
- Place the composer and answer above the start of the selection. Keep the composer mounted while a native searchable picker overlays the editor.

## 0.34.0

- Replace the standalone recorder with VS Code Keyboard Shortcuts. Read per-profile changes for Neovim, inline questions, file history, chat and previews.

## 0.33.0

- Show editor, inline composer and per-file history shortcuts in the sidebar reference.
- Record keys directly in a settings editor with conflict checks and resets. Keep native shortcuts in VS Code's Keyboard Shortcuts editor.

## 0.32.0

- Preview code selections while navigating or filtering inline history. Show line spans before question titles and flag unresolved entries.

## 0.31.1

- Select the exact code span when opening an inline answer and show the current line range, including relocated code.

## 0.31.0

- Browse and search local per-file inline questions inside the editor, independently of sidebar conversations.
- Relocate moved code when possible and explicitly follow up on a saved answer. Allow individual deletion and opt-out of local history.

## 0.30.0

- Share the sidebar's grouped model picker with the inline composer. Show each available choice, checkmark and speed description in one scrollable list.
- Expand the editor inset for the menu and restore the draft and caret when it closes.

## 0.29.0

- Reuse the sidebar composer and icons in an Insiders editor inset. Keep the native comment fallback for hosts without the proposal.
- Group model controls, preserve drafts while choosing options and support keyboard navigation, text and PDF context in the inset.

## 0.28.0

- Choose the provider, model, reasoning effort, speed and access from the bottom right of the inline question editor or press Alt+M.
- Remember model preferences separately for each provider and keep access overrides local to one question.
- Restore the draft and keyboard focus after switching options or dismissing a picker.

## 0.27.3

- Enter insert mode in the inline question and return to normal mode on dismissal when VSCode Neovim runs in a separate extension host.

## 0.27.2

- Ask questions in an embedded editor directly below the cursor. Keep the full selection as context and scroll the input into view even at the end of a long selection.
- Focus the question before entering Neovim insert mode. Support multiline input, cancellation and hover navigation.

## 0.27.1

- Ask about a selection with Ctrl+Shift+A in the native window input. The prompt stays visible without inserting a comment widget or switching Vim modes.

## 0.27.0

- Ask a free-form question in a temporary editor input below the selected code. Configure the provider once in user settings.
- Inline questions now default to full access in trusted workspaces. Set `vichat.inlineAccess` to `read` for restricted mode. Sidebar permissions stay separate.

## 0.26.0

- Ask Codex, Cursor or Antigravity about a selection or the current line with Cmd+Alt+E (Ctrl+Alt+E elsewhere). Read the answer in an editor hover without changing the sidebar conversation.

## 0.25.0

- Open file and repository comparisons from ViChat links in the native VS Code diff editors. Support added, deleted and renamed files in open Git worktrees.

## 0.24.1

- Use compact icons with tooltips and accessible labels for editing, withdrawal and queue actions.

## 0.24.0

- Release the Codex writer at the end of each task so another window can continue the same thread.
- Return queued or in-progress questions to the composer and pause follow-ups. Edit the latest question or explicitly confirm removal of the latest Codex turn from shared history.

## 0.23.0

- Switch recent chats with Ctrl+Tab in the sidebar. Hold Ctrl to cycle, reverse with Shift, and press Escape to cancel.
- Consolidate the built-in reader commands and contexts under `vichat.reader.*`.

## 0.22.1

- Close completed input forms, keep answers in collapsed history and allow explicit follow-up on the latest open question.
- Use ViChat settings for Enter and follow-up behavior. Ship built-in preview, window and diff bindings without requiring other extensions.

## 0.22.0

- Added a full-color extension icon and a guide to keyboard navigation, CLI setup and privacy.
- Open settings using the installed extension ID.
- Identify shortcuts that need additional editor or Neovim bindings.

## 0.21.0

- Added configurable reading keys, conflict detection, scroll behavior, sequence timing and recent chat limits.

## 0.20.0

- Integrated Markdown navigation, static HTML, clipboard reading and commit browsing into the chat extension.

## 0.19.1

- Added per-project permission preferences for Cursor and Antigravity.
