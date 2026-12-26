# Design

## Context

见 `proposal.md` — Why。当前约束（源码事实）：

- 容器 `containerVersion=1`、payload `schemaVersion=2`，加密核心（scrypt KEK → AES-256-GCM 包装 DEK → AES-256-GCM 加密 gzip payload，header 作 AAD）已冻结，不得改动。
- `src/shared/migrations/index.ts` 为空壳；`vaultPayloadSchema` 用 `z.literal(2)` 严格校验 `schemaVersion`。
- 写入路径：`SessionService.save` → `saveVaultFile` → `sealPayload` → `writeFileAtomic`（临时文件 + fsync + rename）。
- 解锁路径：`unlockVaultFile` → `unlockVaultContainer`（内部做 `vaultPayloadSchema.safeParse` 与版本判定）。
- 备份：`backups.ts` 的 `createSafetyBackup(path, kind)` 已支持 `pre-import`/`pre-rekey`，保留最近 3 份。
- 并发：仅 `app.requestSingleInstanceLock()`（`src/main/index.ts:29`），无跨进程文件锁。

## Goals / Non-Goals

**Goals:**

- 建立可复用的 payload 迁移框架（版本检测、注册、幂等执行、失败保原文件），使未来版本升级有统一入口。
- 建立跨进程 vault 写入锁，消除多实例/多进程互相覆盖的风险。
- 迁移与锁都不得改变现有加密参数、容器格式或 `schemaVersion=2`。

**Non-Goals:**

- 不实现任何具体字段迁移（阶段 2/3 才加入密码历史、回收站等字段）。
- 不支持降级；未知更高版本仍拒绝。
- 不改变 KDF/AEAD/AAD/nonce/容器格式。
- 不引入新的运行时依赖。

## Decisions

### D1. 迁移逻辑放在 `src/shared/migrations/`，以纯函数实现

迁移是 payload 的纯变换，不依赖 Node/Electron。`src/shared/migrations/index.ts` 导出：

- `VAULT_TARGET_SCHEMA_VERSION = 2`（当前目标版本）。
- `registerMigration(fromVersion, fn)` 与内置注册表（当前为空）。
- `migrateAndValidatePayload(raw: unknown): MigrationResult`，返回 `{ ok: true, payload, migration } | { ok: false, code }`。

**备选**：把迁移放进 `crypto.ts`。否决——`crypto.ts` 是加密核心，混入业务版本逻辑会扩大其职责与安全审查面。

**备选**：迁移抛异常。否决——`shared/` 不能依赖 `main/services/errors.ts` 的 `VaultError`；用 `Result` 判别联合与项目既有 `Result<T>` 模式一致。

### D2. 版本检测先于严格校验

`unlockVaultContainer` 在 `JSON.parse` 后不再直接 `vaultPayloadSchema.safeParse`，改为调用 `migrateAndValidatePayload`：

1. 读取 `raw.schemaVersion`（数字）。
2. `> 目标版本` → `E_UNSUPPORTED_VERSION`。
3. `=== 目标版本` → 用 `vaultPayloadSchema` 严格校验。
4. `< 目标版本` → 逐级执行注册迁移 → 再用 `vaultPayloadSchema` 校验；缺迁移路径 → `E_FILE_CORRUPT`。

这样目标版本的 schema 仍保持严格（`z.literal(2)`），只有旧版本走迁移分支。

### D3. 迁移在 `vault-file.ts` 的解锁路径完成备份与写回

`unlockVaultContainer` 额外返回 `migration: { performed, fromVersion, toVersion }`。`unlockVaultFile(path, password)` 在 `performed === true` 时：

1. `createSafetyBackup(path, 'pre-migration')`（扩展 `BackupKind`）。
2. 用**当前 DEK 与 header** 重新 `sealPayload`（新 payload nonce），`writeFileAtomic` 原子替换。
3. 返回迁移后的 payload 与迁移状态。

**备选**：迁移写回时重新派生 KEK/轮换。否决——只改 payload，无需换密钥；复用 DEK 保持主密码与 `vaultId` 不变，风险更小。

**备选**：迁移在内存完成但不写回，仅本次会话使用。否决——用户明确要求“自动迁移+备份”，且下次解锁会重复迁移。

### D4. 跨进程锁用“锁文件 + 独占创建 + 过期判定”

新增 `src/main/services/file-lock.ts`：

- 锁文件路径 `<vault>.lock`，用 `fs.open(lockPath, 'wx')` 独占创建（原子）。
- 内容：`{ pid, createdAt, vaultPath }`（JSON）。
- 获取失败时读取锁文件：若 `pid` 不存在（`process.kill(pid, 0)` 抛 `ESRCH`）或 `createdAt` 超过阈值（默认 10 分钟），判定为过期，删除后重试一次；否则返回 `E_FILE_LOCKED`。
- 释放：`unlink` 锁文件；写入完成、失败、进程退出（`before-quit`/`dispose`）均释放。

**备选**：引入 `proper-lockfile` 等依赖。否决——无新增依赖约束；自实现足够且可控。

**备选**：锁 vault 文件本身。否决——Node 在 Windows 无可靠的强制文件锁 API。

### D5. 锁的粒度与错误码

- 锁与**文件路径**绑定（规范化后小写，Windows）。
- 不同文件互不阻塞。
- 新增错误码 `E_FILE_LOCKED`，固定文案“密码库正被其他程序使用，请关闭后重试”。

### D6. 迁移状态对渲染层可见

`vault:unlock` 结果新增可选 `migration` 字段（`{ performed, fromVersion, toVersion }`），不含任何凭据内容。渲染层可据此提示“密码库已升级到新版本”。

## Risks / Trade-offs

- [锁文件残留] → 过期判定（PID 存活 + 时间阈值）+ 进程退出主动释放；最坏情况用户手动删除 `.lock`。
- [迁移写回期间崩溃] → 先备份后写回，且写回走原子替换；崩溃时原文件与备份均在。
- [迁移框架当前为空] → 无实际迁移可跑；框架正确性由单元测试（合成旧版本 payload）覆盖，而非真实旧文件。
- [锁与单实例锁语义重叠] → 单实例锁是 app 级（按 userData），跨进程锁是文件级；两者互补，保留单实例锁。
- [Windows 文件句柄/权限差异] → 锁文件与 vault 同目录，复用既有 `writeFileAtomic` 的目录权限假设；失败统一映射为 `E_SAVE_FAILED`/`E_FILE_LOCKED`。

## Migration Plan

- 本变更**不迁移任何现有数据**：`schemaVersion` 保持 2，容器格式不变，现有 `.vault` 无需改动即可继续使用。
- 部署：直接升级应用；旧版本应用仍可读写的文件在新版本下行为不变（版本相等，不触发迁移）。
- 回滚：卸载新版本即可；由于未写入任何新版本数据，回滚无数据风险。
- 未来阶段新增字段时：升 `VAULT_TARGET_SCHEMA_VERSION` 并注册迁移函数，本框架自动生效。

## Open Questions

- 锁文件过期阈值（默认 10 分钟）与 PID 存活判定的跨平台细节，可在实现与测试中确定，不影响 spec 与任务拆分。