# Tasks

## 1. 共享类型与容器头部解析

- [x] 1.1 在 `src/shared/types/backup.ts` 增加 `BackupVaultRelation`（`identical` / `changed` / `foreign` / `unknown`）、`AutoBackupStatus`、`BackupListResult`，并给 `BackupInfo` 增加 `relation` 字段；`src/shared/types/ipc.ts` 的 `backup.list()` 改为返回 `Result<BackupListResult>`，运行 `npm run typecheck` 确认类型报错集中在本增量要改的文件
- [x] 1.2 在 `src/main/services/crypto.ts` 抽出 `parseContainerHeader(bytes)` 并让 `parseContainer` 复用它，保持原有错误码与校验顺序；在 `src/test/unit/main/crypto.test.ts` 补「只读头部即可得到 vaultId」「截断到头部可解析」「坏头部返回 E_FILE_CORRUPT」用例，运行 `npm run test -- src/test/unit/main/crypto.test.ts` 通过（16 passed）

## 2. 主进程：备份与当前密码库的免密关系

- [x] 2.1 在 `src/main/services/backups.ts` 实现头部 `vaultId` 探测与 1 MiB 分块字节比较，`listBackups` 为每份备份计算 `relation`，`createBackup` 返回的 `BackupInfo` 带上 `relation`；更新 `src/test/unit/main/backups.test.ts`，新增「备份后未保存 → identical」「备份后保存过 → changed」「异库备份 → foreign」「备份文件被截断/损坏 → unknown」「大小不同直接判为 changed」用例，运行 `npm run test -- src/test/unit/main/backups.test.ts` 通过（19 passed）
- [x] 2.2 断言判定路径不解密：在 `backups.test.ts` 增加「关系判定不需要密码、且不改动任何文件」的用例（判定前后文件字节不变），并补「跨多个比较块的相同文件仍判为 identical、尾部不同判为 changed」，运行同一测试文件通过

## 3. 主进程：自动备份状态

- [x] 3.1 在 `src/main/services/auto-backup.ts` 暴露 `delayMs` 与 `getSchedule()`（已排队时返回 `{ vaultPath, fireAt }`），`schedule` 记录触发时间、`cancel`/`dispose` 清除；在 `src/test/unit/main/auto-backup.test.ts` 补「默认延迟 5 分钟」「排队后能读到预计触发时间」「连续保存后触发时间后移」「触发/取消后不再报告排队」用例，运行 `npm run test -- src/test/unit/main/auto-backup.test.ts` 通过（10 passed）
- [x] 3.2 在 `src/main/ipc/backup-handlers.ts` 把 `list()` 改为返回 `BackupListResult`，按「开关开启 + 会话解锁 + 路径一致」给出 `nextRunAt`，锁定态返回空列表与 `nextRunAt: null`；在 `src/main/ipc/index.ts` 注入 `settings` 与 `autoBackup`；更新 `src/test/unit/main/backup-handlers.test.ts`（含锁定态、无排队、开关关闭、异库排队四种 `nextRunAt`），运行 `npm run test -- src/test/unit/main/backup-handlers.test.ts` 通过（12 passed）

## 4. 渲染进程：备份中心界面

- [x] 4.1 `BackupPage.tsx` 增加自动备份开关（复用 `useSettingsStore.update`），失败时提示错误且不改变显示状态；更新 `src/test/unit/renderer/backup-page.test.tsx`，新增「开关关闭调用设置 IPC」「开关失败提示错误」用例，运行 `npm run test -- src/test/unit/renderer/backup-page.test.tsx` 通过（15 passed）
- [x] 4.2 页面展示触发规则（延迟时长、连续保存重新计时）与下次备份时间（有排队时显示时间，无排队与关闭时不显示）；补「有排队 / 无排队 / 已关闭」三种文案用例，运行同一测试文件通过
- [x] 4.3 列表每行展示关系标注（一致 / 有修改 / 非当前库 / 无法比较）与免密说明文案，切换开关或窗口重新聚焦时刷新列表；补关系列、刷新用例与「列表文本不含密码/用户名」断言，运行同一测试文件通过

## 5. 收口

- [x] 5.1 运行 `npm run verify`（typecheck + lint + 格式检查 + test + openspec validate）全部通过（1399 passed / 2 skipped）
- [x] 5.2 用构建产物实际打开备份中心核对界面：新增 `src/test/e2e/backup-center.spec.ts`，在 Playwright 启动的真实 Electron 应用中验证开关、触发规则、下次备份时间与关系列（1 passed），并留存浅色与深色截图。`npm run dev` 因已有打包实例占用单实例锁而立即退出，未能通过 dev server 验证
