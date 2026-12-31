# Tasks

## 1. 共享层：类型、常量与 schema

- [x] 1.1 在 `src/shared/types/settings.ts` 新增 `VaultLibraryEntry` 与 `AppSettings.vaultLibrary`，并在 `src/shared/constants.ts` 新增 `VAULT_LIBRARY_LIMIT = 50`；验证 `npm run typecheck` 通过
- [x] 1.2 在 `src/shared/schemas/settings.ts` 新增条目 schema、清单 schema 与别名校验，并接入 `appSettingsFieldSchemas` / `settingsPatchSchema`；验证 `npm run test -- src/test/unit/shared/settings-schemas.test.ts` 通过
- [x] 1.3 在 `src/shared/ipc-channels.ts` 新增 `vault:library-list` / `vault:library-add` / `vault:library-remove` / `vault:library-rename`，并在 `src/shared/types/ipc.ts` 扩展 `WorkbenchApi` 与相关类型；验证 `npm run typecheck` 通过

## 2. 主进程：设置服务

- [x] 2.1 在 `src/main/services/settings.ts` 实现清单的读取容错、去重、上限截断与 `addVaultEntry` / `removeVaultEntry` / `renameVaultEntry`，并让 `recordRecentVault` 同步 `lastOpenedAt`；验证 `npm run test -- src/test/unit/main/settings-service.test.ts` 通过
- [x] 2.2 补充设置服务单测：单条损坏、别名非法、路径重复、超上限、`SETTINGS_VERSION` 不提升导致偏好不被重置、`settings.json` 不含敏感内容；验证 `npm run test -- src/test/unit/main/settings-service.test.ts` 通过

## 3. 主进程：IPC 通道

- [x] 3.1 新增 `src/main/ipc/library-handlers.ts` 实现 5 个 handler（入参 zod 二次校验、路径必须已授权且扩展名为 `.vault`、定位只接受已知库路径）；验证 `npm run test -- src/test/unit/main/library-handlers.test.ts` 通过
- [x] 3.2 在 `src/main/ipc/index.ts` 注册 5 个通道，并在 `src/preload/index.ts` 暴露 `vault.library*` 与 `vault.revealPath`；验证 `npm run test -- src/test/unit/main/preload.test.ts` 通过
- [x] 3.3 在 `src/test/unit/framework/ipc-contract.test.ts` 登记新通道，确认「通道常量 / IPC 类型 / preload / 主进程 handler / 契约测试」5 处同步；验证 `npm run test -- src/test/unit/framework/ipc-contract.test.ts` 通过

## 4. 主进程：导出目标保护（R1）

- [x] 4.1 在 `src/main/services/transfer.ts` 增加「导出目标不得命中任何已知库路径」校验，命中返回 `E_INVALID_INPUT` 且不写盘；验证 `npm run test -- src/test/unit/main/transfer.test.ts` 通过
- [x] 4.2 补充回归测试：目标为清单中另一个库、大小写不同、新路径三种情形；验证 `npm run test -- src/test/unit/main/transfer.test.ts` 通过

## 5. 渲染进程：状态与清理（R2 / R3）

- [x] 5.1 在 `src/renderer/src/stores/vault-store.ts` 导出切换用的清理函数（清定时器、重置保存链），并让 `clear()` 复用；验证 `npm run test -- src/test/unit/renderer/vault-store.test.ts` 通过
- [x] 5.2 在 `src/renderer/src/stores/session-store.ts` 增加库清单状态与加载动作；验证 `npm run test -- src/test/unit/renderer/session-store.test.ts` 通过
- [x] 5.3 修复 `VaultShell.handleClose`：关闭前先 `flushVaultSave()`，失败则中止并提示；验证 `npm run test -- src/test/unit/renderer/vault-shell.test.tsx` 通过

## 6. 渲染进程：库管理页与切换流程

- [x] 6.1 新增 `src/renderer/src/routes/VaultLibraryPage.tsx`：清单展示、创建、打开、切换、重命名、移除、查看文件位置；验证 `npm run test -- src/test/unit/renderer/vault-library-page.test.tsx` 通过
- [x] 6.2 实现切换流程（flush → close → open → 清理 → 导航），落盘失败中止；验证 `npm run test -- src/test/unit/renderer/vault-library-page.test.tsx` 通过
- [x] 6.3 在 `src/renderer/src/App.tsx` 注册 `/vaults` 路由，并在 `WelcomePage.tsx`、`VaultShell.tsx`、`LockedScreen.tsx`、`SettingsPage.tsx` 加入入口；验证 `npm run typecheck` 与 `npm run test -- src/test/unit/renderer` 通过

## 7. 集成与 E2E

- [x] 7.1 在 `src/test/integration/vault-lifecycle.test.ts` 增加多库用例：创建 A/B、切换、隔离、错误密码不影响其他库、旧库 payload 无法写入新库；验证 `npm run test -- src/test/integration/vault-lifecycle.test.ts` 通过
- [x] 7.2 在 `src/test/e2e/vault-flow.spec.ts` 增加多库创建、切换、隔离用例；验证 `npx playwright test` 通过（11 passed）

## 8. 收口

- [x] 8.1 运行 `npm run verify`，确认 typecheck、lint、format:check、test、openspec:validate 全部通过
- [x] 8.2 运行 `npm run dev` 实际验证库管理页与切换流程，记录结果（启动成功；界面路径由 E2E 覆盖）
- [x] 8.3 填写 `docs/features/multi-vault/ACCEPTANCE_REPORT.md`，如实记录执行的测试与未验证项
- [x] 8.4 更新 `docs/roadmap/DEVELOPMENT_PROGRESS.md` 的第一阶段进度

## Workflow follow-up

- 用户确认验收后，用 `/openspec-archive-change` 归档本变更并同步主 specs。
