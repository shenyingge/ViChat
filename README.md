# ViChat

**English** · [简体中文](README.zh-CN.md)

Select code in VS Code and press **`Ctrl+Shift+A`** to ask your AI tool about it. Read the answer beside the code, ask a follow-up or reopen earlier answers for the same file.

[Insiders VSIX releases](https://github.com/shenyingge/ViChat/releases) · [Marketplace](https://marketplace.visualstudio.com/items?itemName=shenyingge.vichat) · [User guide](GUIDE.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md)

<!-- repository-only -->

https://github.com/user-attachments/assets/77261e24-5386-4946-9201-bef1f8d96386

<!-- end-repository-only -->

`0:00` Choose a tool, model and permissions · `0:11` Ask in the sidebar and jump to the source · `0:21` Ask above the selection and follow up · `0:40` Search saved answers · `0:48` Find shortcuts · `0:54` Open and search a Markdown preview

<!-- repository-only -->

<details>
<summary>Watch inline chat only (24 s)</summary>

https://github.com/user-attachments/assets/c0482f6c-e4c9-45ae-996d-8136554b18cb

</details>

<!-- end-repository-only -->

Recorded in VS Code Insiders with ViChat 0.44.1, sample files and simulated AI replies.

MP4 files · [Full tour (71 s)](docs/videos/tour.en.mp4) · [Inline chat (24 s)](docs/videos/inline.en.mp4)

## Install the original cards with an AI assistant

Copy this request to a coding assistant that can run local commands. Save your work and quit Insiders first.

```text
Install ViChat 0.44.1 with original inline cards in my local VS Code Insiders default profile. Check Node.js 22.13+ and Insiders 1.120+ (1.x).
If I supplied a trusted installer ZIP, extract it into a new directory and run the following command there
node scripts/install-insiders.cjs --apply
Otherwise use a fresh copy of my supplied source or fetch it with
git clone --depth 1 --branch v0.44.1 https://github.com/shenyingge/ViChat.git ViChat-0.44.1
Only for the source option, run this in the source root
npm ci --ignore-scripts && node scripts/install-insiders.cjs --apply
Stop if the tag is unavailable or any step fails. Preserve history, unrelated settings and AI accounts. Report the verified version, backup location and how to test after restart.
```

**From the extracted installer ZIP** (bundled VSIX, no npm install required)

```sh
node scripts/install-insiders.cjs --apply
```

**From a fresh source checkout** containing the installer, run at the repository root

```sh
npm ci --ignore-scripts && node scripts/install-insiders.cjs --apply
```

Omit `--apply` to preview configuration changes. The installer replaces Stable in this Insiders profile, backs up existing files before editing them, adds only `shenyingge.vichat` to `enable-proposed-api` and sets `vichat.codeChatLocation` to `original`. Reopen Insiders, select code in a trusted folder and press **`Ctrl+Shift+A`**. The input card should appear **above** the selection.

## Get started

Use desktop VS Code 1.120+ (1.x). Install and sign in to a [supported local client](GUIDE.md#check-the-local-tools) such as Codex, Cursor or Antigravity (`agy`). ViChat follows the VS Code display language and defaults to English.

| Where you want to chat | What to install | `vichat.codeChatLocation` |
| --- | --- | --- |
| Original cards **above** the selection | Insiders VSIX in VS Code Insiders, with the permission below | `original` |
| Native thread **below** the selection | Stable build in VS Code or Insiders | `inline` (default) |
| Separate ViChat panel | Either build | `panel` |

Install one build per profile. Both use `shenyingge.vichat`, so installing Stable replaces the Insiders build. In `inline` mode, ViChat uses the original cards automatically when available.

### Enable the original Insiders cards

1. Get the file ending in `-insiders.vsix` from [GitHub Releases](https://github.com/shenyingge/ViChat/releases) or [build it locally](GUIDE.md#build-from-source). In VS Code Insiders, run **Extensions: Install from VSIX…** from the Command Palette.
2. Run **Preferences: Configure Runtime Arguments**. In `argv.json`, add `shenyingge.vichat` to the existing `enable-proposed-api` array. If the key is missing, add it as shown. Keep your other entries.

   ```json
   {
     "enable-proposed-api": ["shenyingge.vichat"]
   }
   ```

3. Fully quit and restart Insiders. To always use these cards, open **Preferences: Open User Settings (JSON)** and add the following setting to `settings.json`.

   ```json
   {
     "vichat.codeChatLocation": "original"
   }
   ```

The `original` option requires ViChat 0.44.1 or later. If the cards are unavailable, ViChat shows [setup guidance](GUIDE.md#choose-a-build) instead of switching interfaces. The Marketplace build cannot display these cards even with the runtime setting.

## Ask about code

1. Open a trusted local folder and select a block of code. With no selection, ViChat uses the current line.
2. Press `Ctrl+Shift+A` or run **ViChat: Ask about Selection**. Choose your tool and model from the menu at the bottom right. Use `+` to attach a text file or PDF. If your client is missing, run **ViChat: Check Local Tools**.
3. Type a question such as “Why do we check `seen.has(name)` here?” and press `Enter`. Use `Shift+Enter` for a new line. Pressing `Enter` with an empty input asks for an explanation.

### Follow up and revisit answers

On the original answer card, press `i` to ask “Is the order preserved?” ViChat includes the last exchange and the current code. Press `h` to see the file’s history, or run **ViChat: File Q&A History** later.

| Follow up in place | Reopen a saved answer |
| --- | --- |
| `Enter` sends the follow-up. `Esc` returns to the editor. | `j` / `k` preview entries, `/` searches and `Enter` opens an answer. |

ViChat saves successful code questions and answers locally by default. Turn off `vichat.saveCodeHistory` to stop saving new entries. Opening history makes no AI request.

### Use the Marketplace build

Install [ViChat from the Marketplace](https://marketplace.visualstudio.com/items?itemName=shenyingge.vichat) and press `Ctrl+Shift+A` in a trusted project. Version 0.43.3 opens the panel. Starting with 0.44.0, the response streams below the selection. Use **Reply** to continue in the same thread. No experimental API permission is needed.

## Chat in the sidebar

Run **ViChat: Open Chat on the Right** for project-wide questions. Check the working folder and access mode before sending. Press `Esc`, then `f` and the letters beside a source link to jump to that line. Press `i` in the chat to type again.

Model changes during a reply apply to the next message. New chats in the same window and folder reuse model choices and the Codex access selection. Approvals stay separate. The [keyboard guide](GUIDE.md#navigate-without-leaving-the-keyboard) also covers offline Markdown reading, which needs no account.

## Local backup and restore

Moving from `localreview.codex-keys`? Export with the old 0.42.0 build, disable it and reload before installing `shenyingge.vichat`. Restore and verify your data before removing the old build. Keep the unencrypted backup private. The size limit is 64 MiB.

<!-- repository-only -->
[Contribute](CONTRIBUTING.md) · [Tests](TESTING.md) · [Release guide](RELEASING.md) · [Changes](CHANGELOG.md) · [MIT license](LICENSE)
<!-- end-repository-only -->
