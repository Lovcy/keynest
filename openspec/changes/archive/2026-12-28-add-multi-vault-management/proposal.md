# Proposal

## Why

当前 KeyNest 支持打开任意 `.vault` 文件，但同一时间只能有一个活动会话：解锁态下既不能打开另一个库，也不能创建第二个库，用户要在两个库之间来回使用必须反复「关闭 → 重新选择文件 → 重新输入主密码」。同时关闭密码库前不会落盘未保存修改，导出目标路径也只校验「≠ 当前库路径」，多库场景下会静默覆盖另一个库。

本变更在**不修改 `.vault` 容器格式、不改变 KDF/AEAD/密钥层级**的前提下，增加密码库清单与切换器，并修复上述两处既有缺陷。

## What Changes

- 新增密码库清单：在 `settings.json` 中登记非敏感元数据（路径、本地别名、加入时间、最近打开时间），上限 50 条。
- 新增库管理页：创建、打开、切换、重命名、从清单移除、查看文件位置。
- 新增切换流程：落盘当前库未保存修改 → 关闭当前库 → 打开目标库 → 进入锁定页。
- 新增 5 个 IPC 通道：`vault:library-list`、`vault:library-add`、`vault:library-remove`、`vault:library-rename`、`vault:reveal-path`。
- 允许在解锁态下创建或打开另一个密码库（经切换流程）。
- 关闭密码库前 SHALL 先落盘未保存修改；落盘失败 SHALL 中止。
- 导出目标路径 SHALL 不得命中任何已知密码库路径。
- **BREAKING**：无。`.vault` 容器格式、payload `schemaVersion`、桥接协议 `protocolVersion`、扩展 manifest 均不变。

## Capabilities

### New Capabilities

- `vault-library`: 密码库清单的登记、展示、切换、重命名与移除，以及清单元数据的持久化与容错。

### Modified Capabilities

- `vault-session`: 新增切换流程、解锁态下创建/打开另一个库的行为，以及关闭前落盘未保存修改的要求。
- `app-settings`: 新增库清单字段的持久化、容错恢复与容量上限。
- `vault-transfer`: 新增导出目标路径不得命中已知密码库路径的校验。

## Impact

**受影响代码**

- `src/shared/types/settings.ts`、`src/shared/schemas/settings.ts`、`src/shared/constants.ts`
- `src/shared/ipc-channels.ts`、`src/shared/types/ipc.ts`
- `src/main/services/settings.ts`、`src/main/services/transfer.ts`
- `src/main/ipc/library-handlers.ts`（新增）、`src/main/ipc/index.ts`、`src/main/ipc/transfer-handlers.ts`
- `src/preload/index.ts`
- `src/renderer/src/stores/vault-store.ts`、`session-store.ts`
- `src/renderer/src/routes/VaultLibraryPage.tsx`（新增）、`App.tsx`、`EntryRedirect.tsx`、`WelcomePage.tsx`、`LockedScreen.tsx`、`SettingsPage.tsx`
- `src/renderer/src/components/layout/VaultShell.tsx`

**受影响测试**

- `src/test/unit/main/settings-service.test.ts`、`settings-handlers.test.ts`、`transfer.test.ts`、`session.test.ts`
- `src/test/unit/framework/ipc-contract.test.ts`
- `src/test/unit/renderer/vault-library-page.test.tsx`（新增）、`vault-shell.test.tsx`、`vault-store.test.ts`
- `src/test/integration/vault-lifecycle.test.ts`
- `src/test/e2e/vault-flow.spec.ts`

**不受影响**

- `.vault` 容器字节布局与 header schema
- `src/shared/migrations/` 全部迁移函数
- `src/main/services/crypto.ts`、`vault-file.ts`、`file-lock.ts`
- 桥接协议与 `extension/`
- 依赖：不新增任何依赖

**风险**

- 导出覆盖其他库（高）→ 新增路径校验
- 切换丢失未保存修改（高）→ 切换与关闭前强制落盘
- 切换后渲染进程残留（中高）→ 清理保存定时器与保存链
- 库清单元数据明文持久化（中）→ 仅路径与别名，文档中说明
