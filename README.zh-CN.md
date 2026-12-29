# ViChat 中文指南

[English](README.md) · **简体中文**

<!-- repository-only -->
[参与开发](CONTRIBUTING.zh-CN.md) · [测试](TESTING.zh-CN.md) · [发布指南](RELEASING.zh-CN.md) · [更新记录](CHANGELOG.zh-CN.md) · [MIT 许可证](LICENSE)
<!-- end-repository-only -->

ViChat 为 VS Code 和 VS Code Insiders 提供统一的 AI 编程对话侧栏。用键盘就能提问、从回答跳到源码对应行，再回到原来的会话。即使打开了另一个项目里的文件，ViChat 也会保留对话原来的工作目录。

ViChat 目前支持通过本机命令行客户端接入 **Codex、Cursor 和 Antigravity（agy）**，后续计划接入更多 AI 编程工具。无需安装 AI 客户端也能使用内置阅读器。

界面默认英文，自动跟随 VS Code 的显示语言。中文环境使用简体中文，其他语言回退到英文。在命令面板运行 **配置显示语言**（Configure Display Language），按提示重启 VS Code 即可切换。命令 ID 和已保存的快捷键保持不变。

切换界面语言会保留聊天内容、已保存回答和外部工具提供的原文。

![简体中文侧栏展示了可点击的源码行号和 TypeScript 查询示例。](docs/images/sidebar.zh-cn.png)

*使用 ViChat 实际侧栏渲染的离线示例，未使用 AI 账号。*

**安装稳定版**　商店上架后，在扩展视图搜索 `@id:shenyingge.vichat`。使用本地安装包时选择 **从 VSIX 安装…**。聊天需要至少一个本机客户端，单独阅读无需登录。服务商可能收取费用并按自己的政策处理数据。

[数据与隐私](PRIVACY.zh-CN.md) · [安全报告](SECURITY.zh-CN.md)

<!-- repository-only -->
**无需登录即可验证通信。** 使用 Node.js 22.13 及以上的 22 版本或 Node.js 24，在源码目录执行 `node scripts/ci-test.cjs --mock` 即可，不需要安装依赖。要在编辑器中试用，可按文末说明构建 VSIX。单独使用阅读器无需 AI 服务。
<!-- end-repository-only -->

## 在本地项目中试用

1. 使用 VS Code 1.120.0 或更高的 1.x 桌面版。若从源码构建，请看文末说明。
2. 安装并登录 [Codex CLI](https://developers.openai.com/codex/cli/)，确认 VS Code 能找到 `codex`。只用阅读器可以跳过这一步。
3. 打开你信任的本地项目，运行 **ViChat: 打开右侧聊天**（`codexKeys.focus`），核对工作目录。Codex 侧栏默认只读。
4. 试着提问「从项目入口开始，跟踪第一个请求如何到达处理函数。每一步都给出指向源码的 Markdown 链接，行号使用 #L42 这样的格式。」
5. 按 `Esc`，再按 `f` 和链接旁的字母。如果有多个匹配文件，选中要查看的文件。返回 ViChat 后按 `i` 继续输入。

没有最近聊天时，点击 **查找项目入口** 或 **检查本地改动** 会在输入框中填入可编辑的问题。核对后再点 **发送**。如果历史不可用，可以先点 **检查本机工具** 查看 CLI 路径，然后点 **重新加载会话**。

### 选择安装包

**从开发版迁移**　先保存草稿并结束对话。若原来的 `localreview.codex-keys` 低于 0.42.0，请先在原 ID 下安装可信的 0.42.0 过渡包。导出本地备份、停用旧扩展并重载，再启用 `shenyingge.vichat`。请勿同时启用两个 ID。恢复备份后再次重载，确认历史记录完整再移除旧版。需要回退时先停用新版，再重新启用旧版。在 Insiders 中仅替换 `enable-proposed-api` 里的 ViChat 条目。

| 功能 | 稳定版 | Insiders 版 |
| --- | --- | --- |
| 侧栏聊天、文件链接、Vim 导航 | 支持 | 支持 |
| 选区提问 | 原生评论框 | 启用实验功能后可使用行内输入框，添加文本或 PDF |
| 回答与历史 | 悬浮提示、快速选择和 Markdown 文档 | 启用实验功能后可使用行内卡片、代码预览和追问 |
| 实验接口 | 无需开启 | 行内卡片依赖 editorInsets |

两个安装包共用扩展 ID `shenyingge.vichat`，同一配置文件请选择一个安装。在 Insiders 中安装稳定版仍然使用原生界面。要试用实验功能，请安装 Insiders 版 VSIX，在 **首选项：配置运行时参数** 中把扩展 ID 添加到 `enable-proposed-api` 数组，保留已有条目，然后完全退出并重新打开 Insiders。详见 [VS Code 实验接口指南](https://code.visualstudio.com/api/advanced-topics/using-proposed-api)。关闭 `vichat.inlineComposer` 后输入框改用原生评论框，支持行内卡片的环境仍可显示回答卡片。

## 检查本机工具

先在终端单独安装并登录选用的客户端。Codex 使用 `codex app-server`，Cursor 需要支持 ACP 的 `cursor-agent`，Antigravity 使用 `agy acp`。找不到工具时，检查下表中的本机路径并重载窗口。请勿将令牌填入路径设置。

当前版本的自动通信测试由本机模拟进程完成，不会调用真实模型。CLI 和账号支持的模型、图片、工具权限及额度可能不同。

在命令面板中运行 **ViChat: 检查本机工具**（`vichat.checkTools`），查看 ViChat 找到的实际可执行文件。选择工具可直接打开路径设置。此检查只读取文件信息，不运行工具、不检查登录状态，也不会发送问题。

| 工具 | 用户设置 | 自动查找顺序 |
| --- | --- | --- |
| Codex | `vichat.codexPath` | 先查 VS Code 的 PATH，再查本机常用安装目录 |
| Cursor | `vichat.cursorPath` | 先查 `~/.local/bin/cursor-agent`，再查 PATH 和常用安装目录 |
| Antigravity | `vichat.antigravityPath` | 先查 `~/.local/bin/agy`，再查 PATH 和常用安装目录 |

如果终端与 VS Code 找到的版本不同，请填写可执行文件的绝对路径，不要带参数。支持以 `~/` 开头的路径。手动路径无效时，对应工具将停止启动。重新加载窗口可重启已有连接。路径设置仅在本机生效。

使用 [Antigravity CLI](https://antigravity.google/docs/cli/reference/) 时，在终端执行 `agy --version`、`agy acp --help` 和 `agy login --status` 检查版本、协议支持和登录状态。需要登录时执行 `agy login`。如果旧快捷方式指向已移除的编辑器，请将 `vichat.antigravityPath` 指向可用的 CLI 可执行文件。

## 选区提问

选中一段连续代码，最多 24,000 个字符，按 `Ctrl+Shift+A`（`vichat.explain`）。未选中时使用当前行。按 `Enter` 发送，`Shift+Enter` 换行，`Esc` 取消。空问题默认请求解释代码。问题只发给选中的工具，不会发布到代码审查页面。

按 `Alt+M`（macOS 上为 `⌥M`）选择工具和模型。可选项取决于本机工具和账号。行内提问按工具分别记住模型、推理强度和速度，与侧栏偏好独立。将 `vichat.inlineProvider` 设为 `codex`（默认）、`cursor`、`antigravity`，或用 `current` 跟随侧栏。每次新提问都不附带侧栏聊天和以前的问答。

选区提问的 `vichat.inlineAnswerLanguage` 默认值为 `ui`，按界面语言请求回答。可选 `zh-CN` 固定为简体中文、`en` 固定为英文或 `auto` 跟随问题语言。已有的手动设置会保留，此设置只影响选区提问。`vichat.inlineTimeout` 默认等待 120 秒，可调为 30–900 秒。请求失败或超时时可选择 **复制问题**，只复制问题文字，不包含选区和附件。

### 回看问答

在本地文件中运行 **ViChat: 当前文件问答历史**（`vichat.codeHistory`）。选择问题时可预览匹配的代码。文件有改动时，ViChat 会尝试重新定位选区，无法定位时保留原行号。查看历史不会请求 AI。

稳定版的历史列表中，按回车打开回答。能定位到原代码的记录旁会显示回复按钮，点击后可继续提问。发送时会附带所选的一条历史问答和当前代码，不包含旧附件。

在 Insiders 卡片中，按 `j` 或 `k` 移动，`/` 筛选列表，`Enter` 查看回答，`h` 返回列表，`Esc` 关闭。定位成功后按 `i` 追问，发送时附上这一条问答和当前代码，不带以前的附件。关闭历史保存后，新回答卡片在关闭前仍可追问。点击文件链接，或按 `Tab` 聚焦后按 `Enter`，即可在同一编辑器组跳到对应行或选中代码范围。

### 权限和本地历史

| 用户设置 | 默认值 | 作用 |
| --- | --- | --- |
| `vichat.inlineAccess` | `read` | 分别使用 Codex 只读、Cursor Ask 或 Antigravity Plan。完全访问需要每次确认。 |
| `vichat.defaultAccess` | `read` | Codex 侧栏的初始权限。项目读写模式允许修改工作目录内的文件。 |
| `vichat.confirmFullAccess` | `true` | Codex 侧栏在完全访问模式下发送前询问，可在当前对话中记住授权。 |
| `vichat.saveCodeHistory` | `true` | 本机每个文件保存最近 100 条成功的行内问答。关闭后停止新增。 |

**完全访问可执行命令、联网和修改项目外的文件。** 请先确认所用工具和目录。确认完全访问后，本次行内请求中的后续单次授权可能自动通过。输入框中切换的权限仅对本次提问有效，侧栏独立设置。升级会保留已有的显式用户偏好。工作区不能改写表中的三项权限设置。受限模式下仅启用阅读功能。

问题和回答以明文保存在本机，可能包含敏感代码。扩展还保存时间、工具、位置和选区摘要，不单独保存选区原文或附件。记录按文件 URI 关联，重命名后不会自动迁移。在命令面板中运行 **ViChat: 删除当前文件的已保存问答**（`vichat.deleteCodeHistory`），勾选要删除的记录并确认。此操作只清理本机扩展记录，服务商的历史不受影响。

## 键盘导航

| 按键 | 侧栏操作 |
| --- | --- |
| `Esc` / `i` | 阅读 / 返回输入 |
| `j`、`k` / `d`、`u` | 滚动 / 向下或向上翻页 |
| `gg` / `G` | 到开头 / 跟随最新回答 |
| `f` 加字母 | 打开可见链接 |
| `gf` / `gd` | 打开本地源码引用 |
| `Ctrl+Tab` | 切换对话，输入时也可用。按住 Ctrl 连按 Tab 轮选，加 Shift 反向，松开确认，Esc 取消。 |
| `Space Space` / `Space h` | 最近会话 / 搜索历史 |
| `Space p` / `a` | 选择项目 / 智能体 |
| `?` | 查看快捷键或打开设置 |

在 **键盘快捷方式** 中搜索 `vichat.bind.`，保留默认的 When 条件。当前本地配置文件中最后一个匹配绑定生效。聊天阅读支持一到两个字母或空格序列，和预览共用的操作使用单字母，大写用 Shift 录入。行内卡片支持用 Alt 加字母打开设置，发送可选 Enter、Ctrl+Enter 或 Cmd+Enter。搜索 `vichat.reading` 可调整滚动和最近会话数量。

使用 VSCode Neovim 时，可在普通和可视模式下把 `<leader>aq` 映射到 `vichat.explain`，普通模式下把 `<leader>ah` 映射到 `vichat.codeHistory`。动态映射需要在 Neovim 配置中读取 `vichat.editorKeys` 并定义 `ViChatReloadKeys`。录入时只录空格后的字母。静态映射不会自动更新。

### 阅读文档和比较提交

运行 **Markdown: 打开侧边预览**。按 `/` 搜索，`n`、`N` 切换匹配项，`f` 选择链接，`Space m` 返回源码。`Ctrl+W h/l` 可切换窗格。运行 `vichat.reader.open` 查看静态 HTML，或用 `vichat.reader.clipboard` 把剪贴板内容当作 Markdown 快照阅读。只有手动触发才读取剪贴板，不会把它发给 AI。只读多文件差异中启用文件列表后，按 `Esc`，再用 `j/k` 和 `Enter` 选择文件。

以下地址可用作 Markdown 链接目标。请把示例替换成本机能解析的 7–40 位十六进制提交哈希。第一条比较已打开的仓库，第二条比较单个文件。重命名用新路径，删除用旧路径。比较不会切换分支，也不包含未提交的修改。

```text
/work/app#diff=123abcd..456def0
/work/app/src/My%20File.ts#diff=123abcd..456def0
```

### 多窗口与撤回

不同窗口可同时运行不同会话。每轮结束后，ViChat 会释放 Codex 会话的写入连接。如果其他客户端仍在使用该会话，可以保留草稿和附件稍后重试，或创建副本。ViChat 不会抢占写入权或自动重发。

启用 `vichat.restoreLastChat` 后，如果上次 Cursor 或 Antigravity 对话的目录与受信任的本地工作区根目录一致，打开侧栏时可自动重连。Cursor 使用 Ask 或 Plan，Antigravity 使用 Plan。恢复不会自动发送问题。其他项目的会话可从历史列表手动打开。

ViChat 最多列出最近 250 个 Cursor 和 Antigravity 会话。本地索引保存标识、目录、标题、模型选项和时间戳，标题可能包含提问片段。0.41 读取旧索引并单独保存更新。降级到 0.40 时只能看到旧索引，重新安装 0.41 后可再次查看新记录。

队列中的回弯箭头可以取回文字。生成时点击回弯箭头会尝试停止并取回问题和附件。铅笔按钮只取回最近一次问题的文字。在支持撤回的 Codex 会话中，确认撤回会删除所有窗口共享的最后一轮问答。文件修改、已执行命令和外部操作不会撤销。重发前请重新添加附件。

若在连接建立前点击停止，尚未发送的问题和附件会回到输入框。停止后队列会暂停。模型失效或发送失败时，请检查保留的消息、当前模型和对话历史，确认后再手动发送，避免重复执行。历史读取连接中断不会关闭独立的写入连接。

如果 Codex 在回复中途断开，展开 **中断前的回复** 可查看本窗口已经收到的文字。ViChat 会暂停队列，在内存中保留问题和附件。点击 **重连** 刷新会话，核对最后一轮回答再决定是否重发。重连本身不会提交问题。关闭窗口前请复制需要保留的未保存内容。

### 本地备份与恢复

1. 等待对话完成，关闭其他 ViChat 窗口。在可信窗口运行 **ViChat: 导出本地备份**。请选择项目以外的私人目录和新文件名，所在磁盘需支持硬链接。
2. 验证恢复结果前，请保留原安装和原配置。跨扩展 ID 迁移时，在旧 ID 下导出，再用新 ID 恢复。两个版本都需具备相应命令。
3. 在同一台机器上执行 **ViChat: 恢复本地备份**，仅选择自己创建且可信的备份。恢复后重新加载窗口，核对原文件路径下的问答记录以及会话列表。

备份**未加密**，文件上限为 64 MiB。内容包括最多 250 条可见的 ACP 会话索引、已保存的选区问答、目录列表和模型偏好。校验值可以发现意外改动，无法确认备份来源。请勿分享或提交备份。

CLI 管理的完整对话、登录信息、CLI 设置、授权、窗口导航、草稿和待发附件不随备份迁移。对应的会话仍需保留在本机 CLI 中。恢复会跳过已有记录和偏好键，列表按整个键保留。若合并后会话数超过 250，恢复将在写入前停止。恢复中断后可重试以补充缺失记录。文件路径和 CLI 账号不会自动变更。

## 运行条件和隐私

- 聊天需要兼容的命令行工具、账号和网络。ViChat 使用 `codex app-server`。可选的 ACP 工具位于 `~/.local/bin/cursor-agent` 和 `~/.local/bin/agy`。查询 Cursor 用量时会在空白临时目录中使用 `/usr/bin/python3` 和 CLI 的 `/usage`。
- 工具可能将问题、附件、PDF 提取的文字和工作区上下文交给服务商处理，适用各自的数据保留规则、额度和收费标准。扩展不含订阅。各 CLI 管理自己的凭据和会话。ViChat 在本机保存项目引用、会话 ID 和偏好。更新前请保存草稿。用浏览器打开本地 HTML 可能执行页面脚本。
- 主要面向 macOS 桌面版的本地文件夹。Windows CLI 路径、Linux 和远程工作区尚未验证。不支持虚拟工作区。Neovim 和官方 Codex 扩展均为可选项。
- ViChat 是独立项目。随包提供的第三方组件声明见 `THIRD_PARTY_NOTICES.txt`。

## 从源码构建

准备 Node.js 22.13 及以上的 22 版本或 Node.js 24 和 npm，在项目根目录运行以下命令。

```sh
npm ci --ignore-scripts
npm run verify:source
npm run test:ci
npm run package:all
```

两个 VSIX 安装包会生成在 `dist/`。单独构建可运行 `npm run package:stable` 或 `npm run package:insiders`。构建使用临时目录，保留原始项目清单，不会自动发布。

在本机分别运行 `npm run smoke:stable` 和 `npm run smoke:insiders` 可检查扩展宿主。测试需要对应的 VS Code 桌面应用，使用临时配置、示例文件和模拟 CLI。请依次运行，让测试窗口保持焦点。测试不会使用真实 AI 账号。
