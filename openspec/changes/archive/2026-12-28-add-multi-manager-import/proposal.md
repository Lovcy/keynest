# Proposal

## Why

当前第三方明文导入只认 Chrome / Edge / Firefox 的固定列名 CSV，用户从 Bitwarden、1Password、LastPass、KeePass/KeePassXC 迁移过来时只能手工重建。这些来源的导出格式同为 CSV，差异只在列名与附加列，因此可以在不改变加密核心、容器格式与数据模型的前提下统一接入。

## What Changes

- 第三方 CSV 导入的来源范围从 3 类（Chrome / Edge / Firefox）扩展到 6 类，新增 Bitwarden、1Password、LastPass、KeePass / KeePassXC。
- 新增**来源识别**：按表头特征自动判定来源；无法判定或存在歧义时要求用户手动指定。
- 列名映射从硬编码别名表改为**按来源的规则表**，新增来源只加表项、不改控制流。
- 分组列（Bitwarden `folder`、1Password `Tags`、LastPass `grouping`、KeePass `Group`）映射为标签，同批次内按名称去重复用。
- Bitwarden `favorite` 与 LastPass `fav` 映射为凭据收藏。
- 所有来源的凭据类型一律为 `website`，不依据 `type` 列或内容猜测银行卡等类型。
- 被丢弃的字段（TOTP、自定义字段、card / identity 专用字段、归档标记）在导入对话框常驻披露，不静默丢弃。
- `E_IMPORT_UNSUPPORTED_FORMAT` 文案改为列出全部受支持来源；选择 `.kdbx`、`.1pux` 或其他非 CSV 文件时明确拒绝并提示先导出为 CSV。
- **非 BREAKING**：既有 Chrome / Edge / Firefox 导入行为保持不变；既有 IPC 调用方不传 `source` 时按自动识别执行。

## Capabilities

### New Capabilities

无。本变更不引入新的持久化行为或新的对外能力边界，全部落在既有第三方导入能力内。

### Modified Capabilities

- `external-import`: 来源范围扩展；新增来源识别、按来源的列映射、分组映射为标签、收藏映射、数据丢失披露、原生格式拒绝。
- `vault-transfer`: 第三方导入的来源说明与预览描述同步扩展；明文导入确认条款的来源范围同步。

## Impact

- 共享层：`src/shared/import/external-import.ts` 改造，新增 `src/shared/import/source-rules.ts`；`src/shared/schemas/transfer.ts`、`src/shared/types/ipc.ts`、`src/shared/error-codes.ts` 扩展。
- 主进程：`src/main/services/transfer.ts` 传入来源并拒绝非 CSV 扩展名。
- 渲染进程：`src/renderer/src/components/transfer/ImportPanel.tsx` 增加来源展示、手选入口与披露说明。
- IPC：**不新增通道**，`vault:parse-external-import` 的入参增加可选 `source`、出参增加 `source` 与 `sourceOverridden`。
- 数据模型：`VaultPayload`、`Credential`、`Tag` 不变；`VAULT_SCHEMA_VERSION` 保持 5；不读写 `settings.json`。
- 依赖：无新增依赖；不需要新的密码学能力。
- 测试：新增来源识别与列映射单元测试、集成测试与 E2E 用例；既有导入用例保持不变。
- 文档：`docs/features/multi-manager-import/` 下 6 份。
