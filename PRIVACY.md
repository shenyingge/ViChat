# Data and privacy

**English** · [简体中文](PRIVACY.zh-CN.md)

## When you use ViChat

| Action | Data involved | What you control |
| --- | --- | --- |
| Read a document | The built-in reader displays local material. | Reading alone needs no AI login. |
| Start or restore a chat | The selected CLI can read its configuration, account status, available models and history. | Check the folder, tool and access mode. Disable `vichat.restoreLastChat` to avoid automatically reopening the last conversation. |
| Send a question | The CLI receives the question and any selected context. Attachments may include extracted PDF text and original images. | Review the prompt and files before sending. The provider can process this material remotely under its own terms. |
| Use a tool or open a link | Depending on the access mode, tools may read or edit files, invoke commands or use the network. Local HTML can run scripts in an external browser. | Start with read-only access. Review approvals and link destinations. |
| Save history | Saved inline answers may include code, paths and private text. ACP entries include session IDs, folders, titles and model settings. For the last 32 turns per chat, the index can also include a session-specific match hash, model name, elapsed time and stopped or denied status. These are included in local backups. | Use `vichat.deleteCodeHistory` to delete local answers for the current file. Manage provider history separately. |
| Export data | Local backups can contain prompts, answers and paths. The file is unencrypted. | Store it outside the repository. Restore only a file you trust. Remove unwanted exports separately. |

ViChat launches local tools using the extension host environment. CLI authentication and provider retention are managed by those tools. A local extension does not make cloud requests private or free. Removing a VSIX or deleting local answers does not delete provider conversations.

## When you contribute

Automated communication tests use invented data, temporary homes and simulated tools. Dependency installation, advisory checks and downloads of browsers or editors may need the network. Live tests are separate and consume the signed-in account's quota. Never attach real session files, raw command output, credential files or backup archives to an issue. Check screenshots for file paths, names, repository details and account indicators. Use [private reporting](SECURITY.md) for sensitive issues.
