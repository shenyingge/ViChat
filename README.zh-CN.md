# ViChat

[English](README.md) · **简体中文**

在 VS Code 里选中代码，按 **`Ctrl+Shift+A`** 向 AI 提问。你可以直接在代码行间阅读回答、继续追问，或回看这个文件以前的问答。

[Insiders 增强包](https://github.com/shenyingge/ViChat/releases) · [扩展商店](https://marketplace.visualstudio.com/items?itemName=shenyingge.vichat) · [使用指南](GUIDE.zh-CN.md) · [隐私](PRIVACY.zh-CN.md) · [安全反馈](SECURITY.zh-CN.md)

<!-- repository-only -->

https://github.com/user-attachments/assets/1cdbeb93-5f67-4ae6-9b4c-9503fcca4ecd

<!-- end-repository-only -->

`0:00` 选择工具、模型和权限 · `0:11` 在侧栏提问并跳转到源码 · `0:20` 在选区上方提问和追问 · `0:40` 搜索历史回答 · `0:47` 查找快捷键 · `0:53` 打开 Markdown 预览并搜索

<!-- repository-only -->

<details>
<summary>只看行间对话（24 秒）</summary>

https://github.com/user-attachments/assets/865560bb-927e-499d-a0ec-2a6c194f533b

</details>

<!-- end-repository-only -->

视频在 VS Code Insiders 中使用 ViChat 0.44.1 实录，使用虚构示例文件和模拟 AI 回复。

MP4 文件 · [完整演示（70 秒）](docs/videos/tour.zh-cn.mp4) · [行间对话（24 秒）](docs/videos/inline.zh-cn.mp4)

## 让 AI 帮你安装原版行间卡片

先保存工作并完全退出 Insiders，再把下面这段话复制给能在本机运行命令的 AI 助手。

```text
请在本机 VS Code Insiders 默认配置中安装 ViChat 0.44.1 原版行间卡片。检查 Node.js 22.13+ 和 Insiders 1.120+（1.x）。
如果我提供了可信安装 ZIP，解压到新目录后在里面运行
node scripts/install-insiders.cjs --apply
否则使用我提供的全新源码副本，或执行
git clone --depth 1 --branch v0.44.1 https://github.com/shenyingge/ViChat.git ViChat-0.44.1
仅在使用源码时，进入源码根目录执行
npm ci --ignore-scripts && node scripts/install-insiders.cjs --apply
如果找不到该标签或任一步骤失败就停止。保留历史记录、其他设置和 AI 账号。完成后告诉我核验过的版本、备份位置和重启后如何验证卡片。
```

**已有安装 ZIP**，在解压目录执行，内含 VSIX，无需安装 npm 依赖。

```sh
node scripts/install-insiders.cjs --apply
```

**已有包含安装脚本的全新源码**，在项目根目录执行。

```sh
npm ci --ignore-scripts && node scripts/install-insiders.cjs --apply
```

去掉 `--apply` 可预览配置改动。安装脚本会替换该 Insiders 配置中的通用版，修改前备份已有配置文件，仅向 `enable-proposed-api` 追加 `shenyingge.vichat`，并将 `vichat.codeChatLocation` 设为 `original`。重新打开 Insiders，在受信任的文件夹中选中代码，按 **`Ctrl+Shift+A`**，输入卡片应出现在**选区上方**。

## 快速开始

请使用 VS Code 1.120 及以上的 1.x 桌面版。先在本机安装并登录一个[支持的 AI 客户端](GUIDE.zh-CN.md#检查本机工具)，例如 Codex、Cursor 或 Antigravity（`agy`）。ViChat 跟随 VS Code 显示语言，默认英文。

| 对话位置 | 安装方式 | `vichat.codeChatLocation` |
| --- | --- | --- |
| 选区**上方**的原版卡片 | 在 VS Code Insiders 中安装增强包并按下方步骤授权 | `original` |
| 选区**下方**的原生对话框 | 在 VS Code 或 Insiders 中安装 Stable 通用版 | `inline`（默认） |
| 独立的 ViChat 面板 | 两个版本均可 | `panel` |

两个安装包共用扩展 ID `shenyingge.vichat`，同一配置文件中只安装一个。安装通用版会替换增强包。使用 `inline` 时，如果增强包已获授权，ViChat 会自动使用原版卡片。

### 开启 Insiders 原版行间卡片

1. 从 [GitHub Releases](https://github.com/shenyingge/ViChat/releases) 下载以 `-insiders.vsix` 结尾的文件，也可以[从源码构建](GUIDE.zh-CN.md#从源码构建)。在 VS Code Insiders 命令面板运行 **扩展：从 VSIX 安装…**，选中该文件。
2. 运行 **首选项：配置运行时参数**。在 `argv.json` 中将 `shenyingge.vichat` 加入已有的 `enable-proposed-api` 数组。如果没有这个设置，按下例添加，保留其他配置。

   ```json
   {
     "enable-proposed-api": ["shenyingge.vichat"]
   }
   ```

3. 完全退出并重新打开 Insiders。要固定使用原版卡片，运行 **首选项：打开用户设置(JSON)**，在 `settings.json` 中添加以下设置。

   ```json
   {
     "vichat.codeChatLocation": "original"
   }
   ```

`original` 选项从 ViChat 0.44.1 开始提供。缺少增强包或授权时，ViChat 会显示[配置提示](GUIDE.zh-CN.md#选择安装包)，不会自动切换界面。商店版即使配置了运行时参数，也无法显示原版卡片。

## 在代码行间提问

1. 打开受信任的本地项目，选中一段代码。没有选区时，ViChat 使用光标所在行。
2. 按 `Ctrl+Shift+A` 或运行 **ViChat: 选区提问**。点击输入框右下角选择 AI 工具和模型，点击 `+` 添加文本或 PDF 附件。如果找不到已安装的客户端，运行 **ViChat: 检查本机工具**。
3. 输入问题，例如“为什么这里要用 `seen.has(name)` 判断？”，按 `Enter` 发送。`Shift+Enter` 换行，留空直接按 `Enter` 则让 AI 解释代码。

### 继续追问和回看历史

在原版回答卡片上按 `i`，可以接着问“这样会保留原来的顺序吗？”。追问会带上上一轮问答和当前代码。按 `h` 查看这个文件的历史，也可稍后运行 **ViChat: 当前文件问答历史**。

| 在原位置追问 | 回看已保存的问答 |
| --- | --- |
| `Enter` 发送追问，`Esc` 返回编辑器。 | `j` / `k` 预览，`/` 搜索，`Enter` 打开回答。 |

ViChat 默认在本机保存成功的代码问答。关闭 `vichat.saveCodeHistory` 可以停止新增记录。打开历史不会向 AI 发送请求。

### 使用商店版

从[扩展商店安装 ViChat](https://marketplace.visualstudio.com/items?itemName=shenyingge.vichat)，在受信任的项目里按 `Ctrl+Shift+A`。0.43.3 版会打开面板。从 0.44.0 开始，回答会在选区下方逐步显示，点击回复可在同一位置追问，无需开启实验接口。

## 在侧栏讨论整个项目

运行 **ViChat: 打开右侧聊天**，确认工作目录和权限后提问。按 `Esc`、`f`，再输入源码链接旁的字母，就能跳转到对应代码行。回到聊天后按 `i` 继续输入。

回复过程中切换模型，从下一条消息生效。同一窗口、同一目录的新对话沿用模型偏好和 Codex 权限选项，单次或当前对话的授权不会转移。[键盘导航指南](GUIDE.zh-CN.md#键盘导航)还介绍了如何离线阅读 Markdown，无需登录账号。

## 备份与迁移

从 `localreview.codex-keys` 升级时，先用旧 ID 的 0.42.0 版导出备份，停用旧版并重载，再安装 `shenyingge.vichat`。恢复后确认数据完整，再移除旧版。备份未加密，上限为 64 MiB，请妥善保存。

<!-- repository-only -->
[参与开发](CONTRIBUTING.zh-CN.md) · [测试](TESTING.zh-CN.md) · [发布指南](RELEASING.zh-CN.md) · [更新记录](CHANGELOG.zh-CN.md) · [MIT 许可证](LICENSE)
<!-- end-repository-only -->
