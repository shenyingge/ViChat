# ViChat

[English](README.md) · **简体中文**

在 VS Code 侧栏提问，从回答直接跳到源码行，再回到原对话。用 Vim 快捷键就能阅读回答和 Markdown。

[安装 ViChat](https://marketplace.visualstudio.com/items?itemName=shenyingge.vichat) · [使用指南](GUIDE.zh-CN.md) · [隐私](PRIVACY.zh-CN.md) · [安全反馈](SECURITY.zh-CN.md)

![ViChat 侧栏中的回答和源码链接](docs/images/sidebar.zh-cn.png)

## 快速开始

1. 在 VS Code 1.120 及以上的 1.x 桌面版中安装 ViChat，登录本机 AI 客户端。目前支持 Codex、Cursor 和 Antigravity（`agy`），后续计划接入更多工具。离线阅读无需账号。
2. 打开可信目录，运行 **ViChat: 打开右侧聊天**。核对工作目录和权限后提问。支持图片的模型可以只发图。
3. 按 `Esc`、`f` 和链接旁的字母跳到源码，按 `i` 继续输入。选中代码后按 `Ctrl+Shift+A` 可直接提问。

界面跟随 VS Code 语言，默认英文。回复时切换模型，从下一条消息生效。同一窗口、同一目录的新对话沿用模型偏好和 Codex 权限选项，单次或当前对话的授权不会转移。

## 选择安装包

- **Stable** 适用于 VS Code 和 Insiders。手动安装稳定版 VSIX 即可使用新版提问面板、回答卡片和文件历史，无需修改启动参数。
- **Insiders** 默认也提供同一面板。若希望在代码行间显示，可安装 [Insiders VSIX](https://github.com/shenyingge/ViChat/releases/latest) 并[启用行间显示](GUIDE.zh-CN.md#选择安装包)。每个配置文件只安装一个版本。

## 备份与迁移

从 `localreview.codex-keys` 升级时，先用旧 ID 的 0.42.0 版导出备份，停用旧版并重载，再安装 `shenyingge.vichat`。恢复后确认数据完整，再移除旧版。备份未加密，上限为 64 MiB，请妥善保存。

<!-- repository-only -->
[参与开发](CONTRIBUTING.zh-CN.md) · [测试](TESTING.zh-CN.md) · [发布指南](RELEASING.zh-CN.md) · [更新记录](CHANGELOG.zh-CN.md) · [MIT 许可证](LICENSE)
<!-- end-repository-only -->
