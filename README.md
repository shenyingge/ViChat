# ViChat

**English** · [简体中文](README.zh-CN.md)

Ask about code in the VS Code sidebar, jump from a reply to the exact source line, then return to the same chat. Use Vim shortcuts to read answers and Markdown without leaving the keyboard.

[Install ViChat](https://marketplace.visualstudio.com/items?itemName=shenyingge.vichat) · [User guide](GUIDE.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md)

![An answer with links to source lines in the ViChat sidebar](docs/images/sidebar.en.png)

## Get started

1. Install ViChat in desktop VS Code 1.120+ (1.x). Sign in to a supported local AI client. Current integrations include Codex, Cursor and Antigravity (`agy`). More tools are planned. Reading works offline without an account.
2. Open a trusted folder and run **ViChat: Open Chat on the Right**. Check the folder and access mode. Ask a question or send just an image if the model supports it.
3. Press `Esc`, then `f` and a link hint to jump to code. Press `i` to type again. Use `Ctrl+Shift+A` to ask about a selection.

ViChat follows VS Code’s display language and defaults to English. A model change during a reply applies to the next message. New chats in the same folder and window reuse your model choices and Codex access selection. Chat approvals stay separate.

## Choose a build

- **Stable** works in both VS Code and Insiders. Install the Stable VSIX for the new question panel, answer cards and file history without changing startup arguments.
- **Insiders** includes the same panel. For optional placement between lines, use the [Insiders VSIX](https://github.com/shenyingge/ViChat/releases/latest) with [editor insets](GUIDE.md#choose-a-build). Install one build per profile.

## Local backup and restore

Moving from `localreview.codex-keys`? Export with the old 0.42.0 build, disable it and reload before installing `shenyingge.vichat`. Restore and verify your data before removing the old build. Keep the unencrypted backup private.

<!-- repository-only -->
[Contribute](CONTRIBUTING.md) · [Tests](TESTING.md) · [Release guide](RELEASING.md) · [Changes](CHANGELOG.md) · [MIT license](LICENSE)
<!-- end-repository-only -->
