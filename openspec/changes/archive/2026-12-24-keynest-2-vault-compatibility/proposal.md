# Proposal

## Why

2.0 需要在不改变现有加密核心的前提下扩展 vault payload（阶段 2/3 将加入密码历史、回收站等字段），并保证同一 `.vault` 不会被多个进程/实例互相覆盖。当前 `src/shared/migrations/index.ts` 是空壳（仅 `export {}`），且写入只依赖 app 级单实例锁，缺少跨进程写入互斥。本变更先建立可复用的迁移框架与跨进程写入锁，为后续阶段铺路。

## What Changes

- 新增 payload `schemaVersion` 检测与迁移框架（MigrationRunner）：迁移注册、幂等执行、失败保原文件。
- 新增迁移前加密备份，复用现有 `backups.ts` 机制（同目录 `.vault` 备份，保留最近 3 份）。
- 新增跨进程文件锁：同一 vault 写入互斥；锁冲突返回明确错误且不覆盖文件。
- 修改保存与主密码轮换写入流程：写入前获取跨进程锁，完成后释放。
- 修改解锁流程：解密后检测 payload 版本，存在迁移路径时自动迁移（先备份，成功才原子替换）。
- 明确不支持降级：未知更高版本仍返回 `E_UNSUPPORTED_VERSION`。
- **非 BREAKING**：容器格式、KDF/AEAD/AAD、`containerVersion=1`、`schemaVersion=2` 均不变。

## Capabilities

### New Capabilities

- `vault-migration`: payload `schemaVersion` 检测、迁移注册与幂等执行、迁移前加密备份、失败回滚与解锁时自动触发。
- `vault-write-lock`: 跨进程 vault 文件锁的获取、持有、释放与冲突处理。

### Modified Capabilities

- `vault-file`: 保存与主密码轮换写入前必须获取跨进程锁；锁冲突时的错误与不覆盖行为。
- `vault-session`: 解锁流程在解密后按需触发自动迁移，并向渲染层返回迁移状态。

## Impact

- 代码：实现 `src/shared/migrations/index.ts`；修改 `src/main/services/vault-file.ts`、`src/main/services/session.ts`、`src/main/services/backups.ts`；新增 `src/main/services/file-lock.ts`。
- 错误码：拟新增 `E_FILE_LOCKED`（固定文案，如“密码库正被其他程序使用，请关闭后重试”），需同步 `error-codes.ts` 与其测试。
- IPC：无新增通道；`vault:get-session` 可能新增迁移状态字段（可选）。
- 依赖：无新增。
- 加密：不变（KDF/AEAD/AAD/容器格式/`schemaVersion=2` 冻结）。
- 测试：新增迁移与文件锁单元/集成测试；回归现有 `vault-file`/`session`/`backups` 测试。
- 安全：迁移与锁均不得放宽现有安全基线；迁移过程不得明文落盘。