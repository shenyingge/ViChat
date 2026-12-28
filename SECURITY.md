# Reporting a security issue

**English** · [简体中文](SECURITY.zh-CN.md)

Please keep possible security issues out of public issues and pull requests. Examples include an unexpected permission grant, sending data to another session, unintended command execution and disclosure of local answers.

## Private reporting

If the repository's **Security** tab offers **Report a vulnerability**, use it. If that option is unavailable, ask the maintainer for a private channel without including technical details. Do not send sensitive details until a private channel is confirmed. No dedicated mailbox or response deadline is advertised.

Include the extension version, Stable or Insiders, operating system, provider and CLI version if relevant, the access mode, expected behavior and impact. Describe the smallest reproduction using a disposable folder and synthetic files. Exclude tokens, account IDs, personal paths, chat exports and backups.

## Scope and handling

The current development version is the first target for fixes. Mention earlier affected versions if known. There is no guaranteed backport schedule. Maintainers should reproduce the problem privately, check both packages and the permission boundaries involved, and agree on disclosure timing before sharing details. For a provider-only issue, contact the provider privately.

For ordinary reproducible problems use the bug template. See [Privacy](PRIVACY.md) for what to remove from a report.
