# ViChat 发布指南

[English](RELEASING.md) · **简体中文**

## 当前状态

计划仓库为 `shenyingge/ViChat`，本地配置不会创建远程仓库。开发版扩展 ID 为 `localreview.codex-keys`。GitHub Release 和 Marketplace 都默认关闭，各有独立开关。源码清单保留 `private: true`，避免误发到 npm。

## 整理源码

1. 确认仓库所有者、名称、MIT 许可证和版权署名。检查图标、截图和捆绑代码的来源与使用权限。保留[第三方声明](THIRD_PARTY_NOTICES.txt)和 [JSON 解析器许可证](vendor/jsonc-parser/LICENSE.md)。
2. 阅读[安全报告指南](SECURITY.zh-CN.md)和[隐私说明](PRIVACY.zh-CN.md)。邀请用户报告问题前设置私密渠道。公开仓库前检查提交历史、构建产物、本机路径、个人标识、凭据和备份文件。
3. Marketplace 发布者需要单独注册，不能从 GitHub 用户名推断。先验证跨 ID 导出和恢复，再更改扩展 ID。同步修改两份 README 和 Insiders 运行时参数。新 ID 使用独立存储。核对已保存的问答、会话索引和偏好前，请保留原安装。
4. 核对 `package.json`、`package-lock.json` 和中英文更新记录中的版本。执行下面的本机检查，查看两个归档包，并使用可信旧版 VSIX 和临时数据演练安装、降级和重新安装。

## 仅验证，不发布

```sh
npm ci --ignore-scripts
npm run verify:source
npx playwright install chromium
npm run check:all
npm run test:stress
npm run test:soak -- 60
```

桌面测试矩阵参见[测试指南](TESTING.zh-CN.md#云端回归测试)。仓库创建后可通过 **Run workflow** 手动检查 CI。建议将 **ViChat verified** 设为合并前的必需检查，并限制创建版本标签的权限。下载后用 SHA256SUMS 核对实际测试的产物。演练期间两个发布开关均保持未设置状态。

## 将来启用发布

| 目标 | 条件 | 产物 |
| --- | --- | --- |
| GitHub Release | 向配置的仓库推送与版本匹配的标签，全部检查通过，并将仓库变量 `VICHAT_GITHUB_RELEASE` 设为 `true` | Stable、Insiders 两个 VSIX 和 SHA256SUMS |
| Marketplace | GitHub Release 成功，`VICHAT_MARKETPLACE` 为 `true`，使用正式发布者，并在 `marketplace` 环境中配置密钥 `VSCE_PAT` | 仅限经过验证的 Stable VSIX |

获准后再启用对应目标。版本标签如 `v0.42.0` 必须与清单完全一致。普通分支推送、拉取请求、手动运行和定时任务均不会发布。Insiders 使用 editorInsets，不进入 Marketplace。工作流无需 AI 凭据。

添加 Marketplace 凭据前请设置部署保护。发布失败时，先核对已存在的版本和文件再决定是否重试。保留已发布的标签。若需回退，请关闭发布开关，保留上一个 VSIX，必要时从可信备份恢复。修复后使用新的补丁版本。
