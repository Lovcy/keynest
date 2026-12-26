# Tasks

## 1. 数据模型与迁移

- [x] 1.1 在 `src/shared/types/vault.ts` 新增 `TrashEntry` 并给 `VaultPayload` 增加 `trash`，把 `VAULT_SCHEMA_VERSION` 与 `src/shared/schemas/vault.ts` 的 `schemaVersion` 升到 4，新增 `trashEntrySchema` 与 `trash` 数组（上限 5000），验证 `npm run typecheck` 通过
- [x] 1.2 新增 `src/shared/migrations/v3-to-v4.ts` 与 `src/shared/migrations/builtin.ts` 登记，`src/shared/migrations/index.ts` 的 `VAULT_TARGET_SCHEMA_VERSION` 改为 4，验证 `npm run typecheck` 通过
- [x] 1.3 更新 `src/test/unit/shared/migrations.test.ts` 的目标版本断言，并补充 3→4 迁移用例（补空数组、幂等、缺 trash 原样返回、迁移后通过 schema），验证该测试文件通过
- [x] 1.4 更新既有测试夹具的 `schemaVersion` 与 `trash` 字段（含 `legacy-vault-format`、`vault-migration`、`crypto`、`session` 的版本断言），验证 `npm run typecheck` 通过

## 2. 图片引用与 store 逻辑

- [x] 2.1 修改 `src/shared/payload-integrity.ts` 的 `pruneUnusedImages`：图片引用扫描同时纳入 `payload.trash[].credential`，验证 `src/test/unit/shared/payload-integrity.test.ts` 通过
- [x] 2.2 修改 `src/renderer/src/stores/vault-store.ts`：`deleteCredential` 改为软删除（满 5000 返回 false），新增 `restoreTrashEntry`、`purgeTrashEntry`、`emptyTrash`，验证 `npm run typecheck` 通过
- [x] 2.3 扩展 `src/test/unit/renderer/vault-store.test.ts`：删除进回收站、满 5000 拒绝、恢复、同 id 生成新 id、分类缺失置未分类、标签缺失忽略、永久删除、清空回收站，验证该测试文件通过

## 3. 导出与导入剥离回收站

- [x] 3.1 修改 `src/main/services/transfer.ts`：导出前剥离 `trash`，导入返回前剥离 `trash`，验证 `npm run typecheck` 通过
- [x] 3.2 修改 `src/shared/merge.ts`：`mergePayload` 与 `applyOverwrite` 忽略传入 payload 的 `trash` 并保留当前 `trash`，验证 `npm run typecheck` 通过
- [x] 3.3 扩展 `src/test/unit/main/transfer.test.ts` 与 `src/test/unit/shared/merge.test.ts`：导出不含回收站、导入忽略回收站、合并保留当前回收站，验证两个测试文件通过

## 4. 回收站界面

- [x] 4.1 新增 `src/renderer/src/routes/TrashPage.tsx`：按删除时间倒序展示名称/删除时间/账号项数量，恢复、永久删除、清空回收站均二次确认，空状态与返回工作台入口，验证 `npm run typecheck` 通过
- [x] 4.2 在 `src/renderer/src/App.tsx` 注册 `/vault/trash` 路由，在 `src/renderer/src/components/layout/VaultShell.tsx` 加入口，验证 `npm run typecheck` 通过
- [x] 4.3 修改 `src/renderer/src/components/credentials/DeleteCredentialModal.tsx` 文案为「可在回收站中恢复」，并让 `CredentialDetailPage` 处理 `deleteCredential` 返回 `false`（回收站已满）的提示，验证 `npm run typecheck` 通过
- [x] 4.4 新增 `src/test/unit/renderer/trash-page.test.tsx`，覆盖空状态、列表顺序与字段、恢复调用 store、永久删除确认与取消、清空回收站、列表不含秘密，验证该测试文件通过

## 5. 安全断言与回归

- [x] 5.1 新增静态扫描断言：`TrashPage.tsx` 不含网络请求、logger、`localStorage`/`indexedDB`，且不引用 `passwordHistory`，验证对应测试文件通过
- [x] 5.2 回归 `crypto`/`vault-file`/`session`/`vault-migration`/`legacy-vault-format`/`credential-management` 测试，验证 `npm run test` 全绿

## 6. 文档与门禁

- [x] 6.1 更新 `docs/ARCHITECTURE.md`（目录树新增 `v3-to-v4.ts` 与 `TrashPage.tsx`、payload 版本、回收站链路）与 `TECHNICAL_DESIGN.md`（回收站章节：结构、上限、删除/恢复/永久删除、导出导入、迁移），验证 `npm run format:check` 通过
- [x] 6.2 运行 `npm run verify` 全绿并记录结果（typecheck + lint + format + test + openspec validate）

## Workflow follow-up

- 用户确认后使用 `/openspec-archive-change` 归档本变更，并同步主 specs。