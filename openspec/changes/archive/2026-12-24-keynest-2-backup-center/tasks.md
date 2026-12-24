# Tasks

## 1. 备份服务

- [x] 1.1 在 `src/main/services/backups.ts` 新增 `createBackup`、`listBackups`、`verifyBackup`、`restoreBackup`，备份命名 `<库名>.backup-<时间>.vault`、保留 5 份，验证 `npm run typecheck` 通过
- [x] 1.2 新增 `src/test/unit/main/backups.test.ts`，覆盖生成、保留上限、生成失败不影响原库、列表排序与过滤、验证成功/错误密码/损坏文件、恢复流程与 `pre-restore` 备份，验证该测试文件通过

## 2. 会话与自动备份

- [x] 2.1 在 `src/main/services/session.ts` 新增 `reloadAfterRestore(password)`（重新读取文件并 `applyUnlocked`），验证 `npm run typecheck` 通过
- [x] 2.2 新增 `src/main/services/auto-backup.ts` 的 `AutoBackupScheduler`（5 分钟防抖、锁定/关闭/退出清除），并在 `handlers.save` 成功后调度，验证 `npm run typecheck` 通过
- [x] 2.3 新增 `src/test/unit/main/auto-backup.test.ts`，覆盖延迟触发、连续保存只触发一次、锁定后不触发、开关关闭不触发、dispose 清除定时器，验证该测试文件通过

## 3. 设置项

- [x] 3.1 在 `src/shared/types/settings.ts` 的 `AppSettings`、`src/shared/schemas/settings.ts` 的 schema、`src/shared/constants.ts` 的 `DEFAULT_APP_SETTINGS` 与 `src/main/services/settings.ts` 的 `SETTINGS_FIELDS` 新增 `autoBackupEnabled`（默认 true），并接入 patch schema，验证 `npm run typecheck` 通过
- [x] 3.2 扩展 `src/test/unit/shared/settings-schemas.test.ts` 与 `src/test/unit/main/settings-service.test.ts`：默认值、持久化、字段损坏回退、patch 接受与拒绝，验证两个测试文件通过
- [x] 3.3 在 `src/renderer/src/routes/SettingsPage.tsx` 增加「自动备份」开关并接入 settings store，验证 `npm run typecheck` 通过

## 4. IPC 通道

- [x] 4.1 新增 `backup:list`、`backup:create`、`backup:verify`、`backup:restore` 通道常量、IPC 类型、preload 接口、`src/main/ipc/backup-handlers.ts` 与注册，验证 `npm run typecheck` 通过
- [x] 4.2 扩展 `src/test/unit/framework/ipc-contract.test.ts`、`src/test/unit/main/ipc-bootstrap.test.ts`、`src/test/unit/main/preload.test.ts`，并新增 `src/test/unit/main/backup-handlers.test.ts` 覆盖列表/创建/验证/恢复与入参校验，验证四个测试文件通过

## 5. 备份中心界面

- [x] 5.1 新增 `src/renderer/src/routes/BackupPage.tsx`：备份列表（时间/大小/校验状态）、立即备份、验证弹窗、恢复分步确认，验证 `npm run typecheck` 通过
- [x] 5.2 在 `src/renderer/src/App.tsx` 注册 `/vault/backup`，在 `src/renderer/src/components/layout/VaultShell.tsx` 加入口，在 `src/renderer/src/styles/global.css` 加样式，验证 `npm run typecheck` 通过
- [x] 5.3 新增 `src/test/unit/renderer/backup-page.test.tsx`，覆盖空状态、列表字段、立即备份、验证成功/失败、恢复确认与取消、列表不含秘密，验证该测试文件通过

## 6. 安全断言与回归

- [x] 6.1 新增静态扫描断言：`backups.ts` 与 `BackupPage.tsx` 不含网络请求、logger、`localStorage`/`indexedDB`，验证对应测试文件通过
- [x] 6.2 回归 `crypto`/`vault-file`/`session`/`transfer`/`vault-migration` 测试，验证 `npm run test` 全绿

## 7. 文档与门禁

- [x] 7.1 更新 `docs/ARCHITECTURE.md`（目录树、备份链路、运行时链路）与 `TECHNICAL_DESIGN.md`（备份中心章节：命名、保留、自动备份、验证、恢复、IPC），验证 `npm run format:check` 通过
- [x] 7.2 运行 `npm run verify` 全绿并记录结果（typecheck + lint + format + test + openspec validate）

## Workflow follow-up

- 用户确认后使用 `/openspec-archive-change` 归档本变更，并同步主 specs。