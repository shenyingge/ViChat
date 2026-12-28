# ViChat 发布指南

[English](RELEASING.md) · **简体中文**

## 当前状态

候选版 ID 为 `shenyingge.vichat`。过渡版为提交 `2f17edbee6db16d9a8e496e77b1193b45c160f9f` 对应的 `localreview.codex-keys` 0.42.0。为老用户保留两种安装包和校验值。源码的 `private: true` 防止误发到 npm。GitHub 和商店发布默认关闭。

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

桌面测试矩阵参见[测试指南](TESTING.zh-CN.md#云端回归测试)。可通过 **Run workflow** 手动检查 CI。建议将 **ViChat verified** 设为合并前的必需检查，并限制创建版本标签的权限。下载后用 SHA256SUMS 核对实际测试的产物。演练期间两个发布开关均保持未设置状态。

## 发布控制

1. 确认商店发布者账号与扩展名称。参考[可信发布](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)，将 OIDC 策略绑定到所有者 `shenyingge`、仓库 `ViChat`、工作流 `extension.yml` 和环境 `marketplace`。对 `github-release` 和 `marketplace` 两个环境配置部署保护，只允许已审核的版本标签。仅商店任务可申请身份令牌，无需商店长期密钥或 AI 账号。
2. 演练期间保持仓库私有。单独获准公开源码后，确认保护规则和私密报告渠道生效。对 main 完成扩展测试，核对产物和 SHA-256，在干净配置中测试安装。
3. 获准发布后，将 `VICHAT_RELEASE_SHA` 设为审核通过的 main 完整提交哈希，将 `VICHAT_GITHUB_RELEASE` 设为 `true`。仅在同时获准上传稳定版时将 `VICHAT_MARKETPLACE` 设为 `true`。从该提交推送匹配的版本标签。演练无需推送标签。分支、PR、定时任务及手动验证均不会发布。
4. 创建 Release 前先核对公开仓库、已批准的提交、main 最新提交、标签、发布者、扩展名称及两个包。GitHub 接收双包及 SHA256SUMS，成功后仅稳定版可上传商店。分别检查线上结果，再清除发布变量。

如果 GitHub Release 已存在，停止并核对远程产物和版本。不得覆盖标签或重复发布已有版本。若 GitHub 成功而商店失败，核实商店状态并重新获准后，仅重试失败的商店任务，复用原来验证过的产物。产物过期时先查清情况再准备补丁版本。保留旧版安装包及私密备份，方便回退。
