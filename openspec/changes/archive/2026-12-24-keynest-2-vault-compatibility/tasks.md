# Tasks

## 1. 迁移框架（shared，纯函数）

- [x] 1.1 在 `src/shared/migrations/index.ts` 实现 `VAULT_TARGET_SCHEMA_VERSION`、迁移注册表与 `migrateAndValidatePayload`（版本检测、逐级迁移、最终 `vaultPayloadSchema` 校验），并新增 `src/test/unit/shared/migrations.test.ts` 覆盖版本相等/旧版本/更高版本/缺路径/幂等，验证 `npm run test -- src/test/unit/shared/migrations.test.ts` 通过
- [x] 1.2 定义并导出 `MigrationResult` 与 `MigrationMeta`（`{ performed, fromVersion, toVersion }`）类型，验证 `npm run typecheck` 通过

## 2. 错误码

- [x] 2.1 在 `src/shared/error-codes.ts` 新增 `E_FILE_LOCKED` 与固定文案“密码库正被其他程序使用，请关闭后重试”，并在 `src/test/unit/framework/error-codes.test.ts` 补充断言，验证该测试文件通过

## 3. 跨进程文件锁

- [x] 3.1 新增 `src/main/services/file-lock.ts`（`acquireVaultLock`/`releaseVaultLock`，锁文件 `<vault>.lock` 独占创建、PID 存活与过期判定、释放），新增 `src/test/unit/main/file-lock.test.ts` 覆盖获取/冲突/释放/过期/不同文件互不阻塞，验证该测试文件通过
- [x] 3.2 在 `SessionService.dispose` 与 `app` 的 `before-quit` 释放本会话持有的锁，补充 `src/test/unit/main/ipc-close-clears.test.ts` 或新增用例，验证测试通过

## 4. 写入路径接入锁

- [x] 4.1 修改 `src/main/services/vault-file.ts` 的 `saveVaultFile`：写入前获取锁、冲突返回 `E_FILE_LOCKED`、成功或失败后释放，并在 `src/test/unit/main/vault-file.test.ts` 补充锁冲突与正常保存用例，验证该测试文件通过
- [x] 4.2 修改 `rekeyVaultFile` 同样接入锁，补充用例，验证该测试文件通过

## 5. 解锁路径接入迁移

- [x] 5.1 修改 `src/main/services/crypto.ts` 的 `unlockVaultContainer`：改用 `migrateAndValidatePayload` 并在结果中返回 `migration` 元数据，在 `src/test/unit/main/crypto.test.ts` 补充“合成旧版本 payload 触发迁移”用例，验证该测试文件通过
- [x] 5.2 修改 `src/main/services/vault-file.ts` 的 `unlockVaultFile`：迁移发生时先 `pre-migration` 备份再原子写回，新增 `src/test/integration/vault-migration.test.ts` 覆盖“备份→迁移→写回→再次解锁不重复迁移”，验证该测试文件通过
- [x] 5.3 修改 `src/main/services/session.ts` 的 `unlock` 返回迁移状态，并在 `src/shared/types/ipc.ts` 的 `UnlockResult` 增加可选 `migration` 字段，补充 `src/test/unit/main/session.test.ts` 用例，验证该测试文件通过

## 6. 备份扩展

- [x] 6.1 扩展 `src/main/services/backups.ts` 的 `BackupKind` 增加 `pre-migration`，并在 `src/test/unit/main/backups.test.ts` 补充“迁移备份保留最近 3 份”用例，验证该测试文件通过

## 7. 文档更新

- [x] 7.1 更新 `docs/ARCHITECTURE.md` 与 `TECHNICAL_DESIGN.md`：补充迁移框架、跨进程写入锁与 `E_FILE_LOCKED` 说明，验证 `npm run format:check` 通过

## 8. 集成回归与门禁

- [x] 8.1 回归现有 `crypto`/`vault-file`/`session`/`backups`/`ipc-contract` 测试，验证 `npm run test` 全绿
- [x] 8.2 运行 `npm run verify` 全绿并记录结果（typecheck + lint + format + test + openspec validate）

## Workflow follow-up

- 用户确认后使用 `/openspec-archive-change` 归档本变更，并同步主 specs。