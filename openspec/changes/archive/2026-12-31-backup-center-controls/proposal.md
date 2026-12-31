# Proposal

## Why

备份中心目前只能「看时间、点验证、点恢复」：自动备份的开关藏在设置页，页面只用一句只读文案提到它；触发时机写死在代码里、用户无从得知下一次备份何时发生；列表也无法回答用户最关心的问题——「这份备份和我现在的密码库还有没有差别」。用户要判断是否恢复某份备份，必须先凭时间猜。

## What Changes

- 备份中心页新增自动备份开关，与设置页共用同一设置项（`settings.json` 的 `autoBackupEnabled`），关闭后保存不再自动触发备份，手动「立即备份」不受影响。
- 备份中心页展示自动备份的触发规则与下一次备份时间：`backup:list` 的返回值扩展为「备份列表 + 自动备份状态」，状态含保存后的延迟时长与已排队备份的预计生成时间。
- 备份中心列表为每份备份标注它与当前密码库的关系（免密判定）：逐字节一致 / 属于当前库但内容不同 / 不属于当前库 / 无法比较；判定只读文件字节与容器头部，不解密、不需要主密码。
- 不改备份的存放位置、命名、保留份数、触发时机与恢复流程。

## Capabilities

### New Capabilities

- `vault-backup`: 备份中心的可见行为：自动备份开关、触发规则与下次备份时间的展示、备份与当前密码库关系的免密判定与展示。

### Modified Capabilities

无。`openspec/specs/` 下目前只有 `app-theme`、`app-tray`、`vault-library`，备份中心的既有行为尚未进入主规格。

## Impact

- 共享层：`src/shared/types/backup.ts`（新增 `BackupListResult`、`AutoBackupStatus`、`BackupVaultRelation`；`BackupInfo` 增加 `relation` 字段）、`src/shared/types/ipc.ts`（`backup.list()` 返回类型）。
- 主进程：`src/main/services/backups.ts`（列表附加免密关系判定）、`src/main/services/auto-backup.ts`（暴露延迟与已排队时间）、`src/main/services/crypto.ts`（抽出仅解析容器头部的函数）、`src/main/ipc/backup-handlers.ts`（组装状态）、`src/main/ipc/index.ts`（注入设置与调度器）。
- preload：`src/preload/index.ts` 不变（`list()` 仍为无参调用），仅类型变化。
- 渲染进程：`src/renderer/src/routes/BackupPage.tsx`（开关、触发规则与下次备份时间、关系列标签）。
- 数据模型：`.vault` 容器、`VaultPayload`、`settings.json` 均不变；无新增依赖、无新增 IPC 通道。
- 测试：`backups.test.ts`、`auto-backup.test.ts`、`backup-handlers.test.ts`、`backup-page.test.tsx`、`crypto` 相关测试需随行为更新。

## Out of Scope

- 指定备份目录、可配置的延迟/间隔、新增触发时机（退出或锁定时补备份、周期备份）、保留份数可调。
- 需要主密码的内容级差异（具体哪几条凭据不同）、备份内搜索。
- 把首页「未备份修改」提醒改为同时考虑备份。
- 关闭自动备份时删除已有备份。
