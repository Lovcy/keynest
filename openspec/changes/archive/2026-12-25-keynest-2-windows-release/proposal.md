# Proposal

## Why

2.0 的功能链路已经闭环，但还没有可交付的发行流程：产物只存在于本地 `dist/`，没有公开分发渠道、没有发布物料、没有真实安装/升级/卸载验收。个人开发者无法申请 OV/EV 代码签名证书，而未签名产物开启自动更新等于远程代码执行通道，因此需要一个不依赖签名、由用户手动分发的发行方案。

## What Changes

- 新增 **GitHub Releases 分发**：每个版本一个 Release，历史版本长期保留、可随时下载，不删除旧 Release。
- 新增**发布物料**：版本说明、隐私政策、安全说明、第三方依赖许可证清单。
- 新增**真实安装/升级/卸载验收**：使用真实 NSIS 安装包（而非解包产物）验证安装、覆盖升级、卸载三态，确认 vault 与设置不丢。
- 新增**手动更新说明**：用户从 Releases 页面下载安装包覆盖安装，附 SHA-256 校验步骤。
- 新增 **SmartScreen 引导**：下载页与 README 说明「更多信息 → 仍要运行」。
- 明确**移出 2.0 范围**：代码签名与自动更新（个人开发者无企业主体；未签名产物不宜自动更新）。
- 扩展 `release-delivery` 规格，覆盖分发渠道、发布物料、真实安装验收与手动更新。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `release-delivery`: 现有规格只覆盖「双产物交付、打包安全、数据目录与升级保护、交付验收报告」。本次扩展为：GitHub Releases 历史版本分发、发布物料清单、真实安装/升级/卸载验收、手动更新与校验和验证、SmartScreen 引导；并明确代码签名与自动更新不在 2.0 范围。

## Impact

- `electron-builder.yml`：产物命名与 Release 资产对齐。
- `scripts/report-hashes.mjs`：扩展为 Release 资产清单（含校验和文件）。
- `scripts/smoke-upgrade.mjs`：从解包产物改为真实安装包安装 → 覆盖升级 → 卸载。
- 新增 `scripts/` 安装/卸载验收脚本。
- 新增 `docs/RELEASES.md`、`docs/PRIVACY.md`、`docs/THIRD_PARTY_LICENSES.md`。
- `README.md`：更新分发渠道、手动更新步骤与 SmartScreen 引导。
- `.github/workflows/`：可能新增 Release 工作流（打 tag → 构建 → 上传资产）。
- `openspec/specs/release-delivery/spec.md`：同步主规格。
- 不引入新运行时依赖；不改变加密、vault 格式、IPC 契约与安全基线。