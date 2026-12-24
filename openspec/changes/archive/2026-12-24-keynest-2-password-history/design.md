# Design

## Context

payload 当前为 `schemaVersion: 2`，`CredentialItem` 字段为 `id / name / username / password / notes / isDefault / createdAt / updatedAt`。密码与银行卡 PIN 共用 `item.password`，用 `credential.type === 'bank-card'` 区分。

阶段 1 已交付 `src/shared/migrations/` 迁移框架：`registerMigration(fromVersion, fn)` + `migrateAndValidatePayload(raw)`，目标版本由 `VAULT_TARGET_SCHEMA_VERSION` 控制，迁移后统一走 `vaultPayloadSchema` 严格校验。当前没有任何真实迁移注册。

密码变更路径有三条：表单保存（`vault-store.updateCredential`）、导入合并「使用导入值」（`merge.ts` 的 `mergeCredential`）、以及本次新增的「恢复历史」。`src/shared/` 不引入 Node，渲染层与主进程都不在该目录放随机数实现。

## Goals / Non-Goals

**Goals:**

- payload schema 升到 3，历史作为 `CredentialItem.passwordHistory` 内嵌在加密 payload 中。
- 迁移 2→3 幂等，旧文件解锁时自动升级，失败保原文件。
- 历史追加/恢复逻辑是 `src/shared/` 纯函数，可离线单测。
- 三条密码变更路径行为一致：旧值进历史。

**Non-Goals:**

- 不记录主密码历史。
- 不为银行卡 PIN 记录历史。
- 不做历史搜索、导出、跨凭据合并。
- 不改变 KDF、AEAD、密钥层级、AAD、nonce 规则与容器格式。
- 不新增 IPC 通道。

## Decisions

### D1. 历史条目结构

```ts
interface PasswordHistoryEntry {
  id: string          // uuid，用于恢复时定位
  value: string       // 被替换掉的旧密码原文
  changedAt: string   // 替换发生时间（ISO）
}

interface CredentialItem {
  // ...既有字段
  passwordHistory: PasswordHistoryEntry[]
}
```

- 理由：`id` 让恢复操作精确定位；`changedAt` 是「旧值被替换的时间」，不是旧值本身的创建时间（旧值创建时间已不可知）。
- 数组按时间倒序，`[0]` 是最新一条。

### D2. schemaVersion 2 → 3，迁移只做补字段

`src/shared/migrations/v2-to-v3.ts` 导出 `migrateV2ToV3(payload: unknown): unknown`：

- 遍历 `credentials[].items[]`，缺少 `passwordHistory` 或不是数组的项补 `[]`。
- 已有数组原样保留（幂等）。
- 非对象/缺 `credentials` 的输入原样返回，交给后续 `vaultPayloadSchema` 判定。
- `VAULT_TARGET_SCHEMA_VERSION` 改为 3。

- 理由：迁移只做最小结构补齐，不猜测历史内容；旧文件本来就没有历史，补空数组是正确的语义。
- 幂等性由「已有数组不动」保证。

### D3. 迁移注册的加载顺序

`src/shared/migrations/index.ts` 在模块加载时调用 `registerBuiltinMigrations()`；`resetMigrationsForTests()` 清空后重新注册内置迁移。

- 理由：`resetMigrationsForTests` 的语义是「清掉测试注册的迁移」，不是「移除产品内置迁移」；否则同一测试文件里先 reset 的用例会丢失 2→3 迁移，产生与顺序相关的失败。
- 内置迁移放在 `src/shared/migrations/builtin.ts`，避免 `index.ts` 与 `v2-to-v3.ts` 循环引用。

### D4. 历史追加/恢复是纯函数

`src/shared/password-history.ts`：

```ts
const PASSWORD_HISTORY_LIMIT = 10

appendPasswordHistory(entries, previousPassword, changedAt, createId): PasswordHistoryEntry[]
restorePasswordHistory(entries, entryId, currentPassword, changedAt, createId):
  { currentPassword: string; entries: PasswordHistoryEntry[] } | null
```

- `appendPasswordHistory`：`previousPassword === ''` 时原样返回；否则 `[{ id, value, changedAt }, ...entries].slice(0, 10)`。
- `restorePasswordHistory`：找不到 `entryId` 返回 `null`；否则移除该条、把原当前密码追加进历史（空则跳过），返回新当前密码与历史。
- `createId` 由调用方注入，避免 `src/shared/` 依赖随机数实现，也让测试可断言。

- 理由：规则集中在一处，三条路径复用同一实现，不会出现「表单记了、导入没记」的分叉。

### D5. 三条记录路径

1. **表单保存**：`vault-store.updateCredential` 在合并前对比 `payload` 中同 id 凭据的 `items`，逐项比较 `password`；对 `credential.type !== 'bank-card'` 且旧值非空、且与新值不同的项调用 `appendPasswordHistory`。
2. **导入覆盖**：`merge.ts` 的 `mergeCredential` 在 `resolution === 'use-import'` 分支里，用 `appendPasswordHistory(current.passwordHistory, current.password, now, newId)` 生成新数组再覆盖字段。
3. **恢复**：新增 `vault-store.restoreItemPassword(credentialId, itemId, entryId)`，调用 `restorePasswordHistory` 更新当前密码与历史。

- 理由：三条路径各自持有「旧值」的上下文，集中在一处反而要传更多参数；纯函数保证规则一致。
- 表单路径只在 `updateCredential` 里做，`addCredential`（新建）不产生历史。

### D6. 详情页展示

`CredentialDetailPage` 的每个账号项下新增 `PasswordHistoryPanel`：

- 仅当 `item.passwordHistory.length > 0` 时渲染。
- 每条显示 `changedAt`（本地时间）与明文密码值，提供「复制」「恢复」。
- 复制走 `clipboard:copy`（`kind: 'password'`），复用自动清除与锁定清理。
- 恢复前 `Modal.confirm` 二次确认，确认后调用 `restoreItemPassword` 并走既有防抖保存。
- 列表超过 5 条时折叠为「展开全部」。

- 理由：历史是账号项级数据，放在账号项卡片内最自然；不新增路由。

### D7. 删除语义

历史随账号项存储，删除账号项或凭据时随对象一起消失，不需要额外清理逻辑。2d 回收站阶段会把凭据快照（含历史）存入回收站，本变更不预留特殊字段。

## Risks / Trade-offs

- **payload 体积增长** → 每项最多 10 条，单条最长 1024 字符，最坏约 10 KB/项；5000 凭据 × 200 项的理论上限会很大，但实际历史条目远少于上限。gzip 后增量有限。
- **历史值明文存在内存中** → 与当前密码同级，随 payload 一起在锁定/关闭时清空；不写日志、不进设置文件。
- **迁移后旧文件立即多出字段** → 迁移写回走既有 `pre-migration` 备份与原子替换，失败保原文件。
- **`resetMigrationsForTests` 语义变化** → 现有 `migrations.test.ts` 需要同步更新目标版本断言；已在任务中列出。
- **恢复操作会改变当前密码** → 二次确认 + 走既有保存链路，不自动保存。

## Migration Plan

1. `VAULT_TARGET_SCHEMA_VERSION` 2 → 3，`vaultPayloadSchema.schemaVersion` 改为 `z.literal(3)`。
2. 新增 `migrateV2ToV3` 并在模块加载时注册。
3. 旧文件解锁时走既有 `unlockVaultFile` 迁移分支：`pre-migration` 备份 → 内存迁移 → 校验 → 原子写回。
4. 回滚：还原 `schemaVersion` 与 `passwordHistory` 字段即可；已升级到 3 的文件不会被 2 版本读取（返回 `E_UNSUPPORTED_VERSION`），这是既有设计，需在发布说明中提示。

## Open Questions

无。PIN 口径、恢复语义、导入覆盖是否记历史均已与用户确认。