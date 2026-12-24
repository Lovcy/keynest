# Tasks

## 1. 数据模型与迁移

- [x] 1.1 在 `src/shared/types/vault.ts` 新增 `PasswordHistoryEntry` 并给 `CredentialItem` 增加 `passwordHistory`，把 `VAULT_SCHEMA_VERSION` 与 `src/shared/schemas/vault.ts` 的 `schemaVersion` 升到 3，验证 `npm run typecheck` 通过
- [x] 1.2 新增 `src/shared/migrations/v2-to-v3.ts` 与 `src/shared/migrations/builtin.ts`，在 `src/shared/migrations/index.ts` 模块加载时注册内置迁移、`resetMigrationsForTests` 后重新注册，并把 `VAULT_TARGET_SCHEMA_VERSION` 改为 3，验证 `npm run typecheck` 通过
- [x] 1.3 更新 `src/test/unit/shared/migrations.test.ts` 的目标版本断言，并补充 2→3 迁移用例（补空数组、幂等、缺 credentials 原样返回、迁移后通过 schema），验证该测试文件通过

## 2. 历史纯函数

- [x] 2.1 在 `src/shared/password-history.ts` 定义 `PASSWORD_HISTORY_LIMIT = 10`、`appendPasswordHistory` 与 `restorePasswordHistory`（空旧值跳过、倒序插入、超限裁剪、恢复时移除该条并追加原当前密码），验证 `npm run typecheck` 通过
- [x] 2.2 新增 `src/test/unit/shared/password-history.test.ts`，覆盖空旧值、相同值、插入顺序、10 条上限、第 11 条裁剪、恢复不存在条目、恢复后历史仍不超限、恢复空当前密码，验证该测试文件通过

## 3. 记录路径

- [x] 3.1 修改 `src/renderer/src/stores/vault-store.ts` 的 `updateCredential`：对比旧 payload 中同 id 凭据的账号项密码，非银行卡且旧值非空且发生变化时追加历史，验证 `npm run typecheck` 通过
- [x] 3.2 修改 `src/shared/merge.ts` 的 `mergeCredential`：`use-import` 覆盖密码时把旧值追加进历史，新增账号项保留导入历史并裁剪到 10 条，验证 `npm run typecheck` 通过
- [x] 3.3 在 `vault-store` 新增 `restoreItemPassword(credentialId, itemId, entryId)`，验证 `npm run typecheck` 通过
- [x] 3.4 扩展 `src/test/unit/renderer/vault-store.test.ts` 与 `src/test/unit/shared/merge.test.ts`：改密记历史、PIN 不记、同值不记、导入覆盖记历史、恢复语义，验证两个测试文件通过

## 4. 历史界面

- [x] 4.1 新增 `src/renderer/src/components/credentials/PasswordHistoryPanel.tsx`：按时间倒序展示历史（时间 + 明文密码）、复制、恢复前二次确认、超过 5 条折叠，验证 `npm run typecheck` 通过
- [x] 4.2 在 `src/renderer/src/routes/CredentialDetailPage.tsx` 的账号项区块接入历史面板，验证 `npm run typecheck` 通过
- [x] 4.3 新增 `src/test/unit/renderer/password-history-panel.test.tsx`，覆盖无历史不渲染、展示时间与明文、复制反馈不含原文、恢复确认取消不改数据、恢复确认后调用 store、超过 5 条折叠，验证该测试文件通过

## 5. 安全断言与回归

- [x] 5.1 新增静态扫描断言：`password-history.ts` 与 `PasswordHistoryPanel.tsx` 不含网络请求、logger、`localStorage`/`indexedDB`，验证对应测试文件通过
- [x] 5.2 回归 `crypto`/`vault-file`/`session`/`vault-migration`/`credential-management` 测试，验证 `npm run test` 全绿

## 6. 文档与门禁

- [x] 6.1 更新 `docs/ARCHITECTURE.md`（目录树新增 `password-history.ts`、迁移文件与历史面板、payload 版本、运行时链路）与 `TECHNICAL_DESIGN.md`（密码历史章节：结构、上限、三条记录路径、PIN 口径、迁移），验证 `npm run format:check` 通过
- [x] 6.2 运行 `npm run verify` 全绿并记录结果（typecheck + lint + format + test + openspec validate）

## Workflow follow-up

- 用户确认后使用 `/openspec-archive-change` 归档本变更，并同步主 specs。