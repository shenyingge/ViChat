# 参与 ViChat 开发

[English](CONTRIBUTING.md) · **简体中文**

每次尽量解决一个能复现的问题。涉及敏感信息时，请先阅读[安全报告指南](SECURITY.zh-CN.md)，避免在公开讨论中泄露细节。

## 无需 AI 账号即可开始

建议使用 Node.js 22.13 及以上的 22 版本或 Node.js 24。在项目根目录依次运行以下命令。第一条无需安装 npm 依赖或 AI 命令行工具。

```sh
node scripts/ci-test.cjs --mock
npm ci --ignore-scripts
npm run verify:source
npm run lint
npm run test:ci
```

模拟测试使用合成消息、本地 Node 子进程和临时用户目录。安装依赖可能访问 npm 仓库。参与日常开发无需运行真实对话脚本。请使用临时测试环境，避免在个人 VS Code 配置中暴露已有会话。

## 代码位置与检查重点

| 模块 | 文件 | 验证重点 |
| --- | --- | --- |
| 对话 | `src/chat/`、`conversation.js`、`remote.js` | 切换会话时保留草稿、队列和中断的回答。 |
| AI 工具 | `src/providers/`、`codex.js`、`acp.js` | 每个请求只结束一次，取消和授权仅作用于原会话。 |
| 历史记录 | `src/sessions/`、`inline-store.js` | 用合成数据测试旧记录、重复导入、写入失败和回退。 |
| 界面 | `media/`、`chat.html`、`l10n/`、`package.nls*.json` | 检查中英文、键盘操作、深浅主题和窄窗口。 |
| 分发 | `scripts/`、`.github/` | 检查两个安装包，确认只有 Insiders 声明 editorInsets。 |

## 提交审查前

- 代码、日志、标识符和注释使用英文。译文放入对应语言资源。文档先更新英文，再在同一次修改中更新简体中文版本。
- 增加能复现问题的测试。用虚构项目和数据说明现象、预期行为和操作步骤。
- 通信层变更请运行 `npm run test:mock:load`。界面变更请先用 `npx playwright install chromium` 安装浏览器，再执行 `npm run test:ui`。界面外观变化时可用 `npm run docs:preview` 更新 README 截图。
- 在装有 Chromium 和 unzip 的 macOS 或 Linux 上执行 `npm run check:all`。桌面、覆盖率和长时间测试参见[测试指南](TESTING.zh-CN.md)。提交时列出尚未验证的项目。
- 请勿提交凭据、备份、生成的 VSIX 或真实聊天记录。加入新的捆绑依赖时请检查并保留其声明。详见[隐私说明](PRIVACY.zh-CN.md)。

## 协作方式

欢迎使用中文或英文提问。围绕行为和证据讨论，避免人身攻击、骚扰和公开他人的个人信息。维护者可以移除不安全的内容或关闭干扰协作的讨论。涉及敏感信息时请通过维护者提供的私密渠道沟通。
