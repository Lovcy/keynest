# Design

## Context

payload 当前为 `schemaVersion: 3`（2c 已加 `CredentialItem.passwordHistory`）。删除路径只有一处：`vault-store.deleteCredential` 用 `filter` 把凭据从 `payload.credentials` 移除，随后 `pruneUnusedImages` 清理不再被引用的图片。账号项删除发生在表单草稿内，保存时才落盘。

阶段 1 已交付迁移框架：`registerMigration(fromVersion, fn)` + `migrateAndValidatePayload(raw)`，内置迁移在 `src/shared/migrations/builtin.ts` 登记，`resetMigrationsForTests()` 后重新登记。

导出/导入在 `src/main/services/transfer.ts`：导出把当前 payload 交给 `createVaultContainer`，导入把 `unlockVaultFile` 的结果返回渲染进程。

用户已确认的业务规则：回收站只收凭据（账号项仍在表单内直接删除）；完全不自动清理；导出/导入不含回收站；恢复同 id 冲突时生成新 id。

## Goals / Non-Goals

**Goals:**

- 删除凭据变为可恢复：整条凭据（含账号项、密码历史、备注、图片引用）进入回收站。
- payload `schemaVersion` 3 → 4，迁移只补 `trash: []`，幂等。
- 回收站页面可列出、恢复、永久删除、清空；默认不自动清理。
- 回收站内容不进入首页/搜索/最近使用/安全检测/导出/导入。

**Non-Goals:**

- 不回收账号项、分类、标签（用户确认仅凭据）。
- 不做自动清理、保留天数设置或容量告警。
- 不新增 IPC 通道，不改 KDF/AEAD/密钥层级/AAD/nonce/容器格式。
- 不做回收站搜索、排序切换、批量恢复。

## Decisions

### D1. 回收站是 payload 顶层数组，不是凭据上的标记

```ts
interface TrashEntry {
  id: string          // 回收站条目 id（uuid），与 credential.id 无关
  credential: Credential
  deletedAt: IsoDateTime
}

interface VaultPayload {
  // ...既有字段
  trash: TrashEntry[]
}
```

- 理由：软删除若用 `Credential.deletedAt` 标记，则所有读取路径（首页、搜索、安全检测、导入合并、统计）都必须记得过滤，漏一处就把已删除凭据显示出来。顶层数组让「有效凭据」的既有语义保持不变，删除路径只需一次搬运。
- 备选：`Credential.deletedAt` 标记 —— 否决，过滤点分散且容易漏。
- `TrashEntry.id` 与 `credential.id` 分开：恢复时可能需要给凭据换新 id，条目 id 保持不变，便于界面定位与测试。

### D2. schemaVersion 3 → 4，迁移只补空数组

`src/shared/migrations/v3-to-v4.ts` 导出 `migrateV3ToV4(payload: unknown): unknown`：

- 缺 `trash` 或不是数组 → 补 `[]`；已有数组原样保留（幂等）。
- 非对象/缺 `credentials` 的输入原样返回，交给目标 schema 判定。
- `VAULT_TARGET_SCHEMA_VERSION` 改为 4，`vaultPayloadSchema.schemaVersion` 改为 `z.literal(4)`，`VAULT_SCHEMA_VERSION` 同步。
- `builtin.ts` 登记 `[2, migrateV2ToV3]` 与 `[3, migrateV3ToV4]`。

- 理由：与 2c 的 2→3 迁移同一模式，旧文件解锁时走既有 `pre-migration` 备份 + 原子写回。

### D3. 图片引用扫描纳入回收站

`pruneUnusedImages` 目前只扫 `payload.credentials[].imageId`。软删除后凭据仍在 payload 内（在 `trash` 里），若不同时扫描 `trash`，删除凭据会立刻清掉它的图片，恢复时图片已丢失。

改为：`usedImageIds` 同时收集 `payload.credentials` 与 `payload.trash[].credential` 的 `imageId`。

- 理由：回收站承诺「恢复后内容与删除前一致」，图片是内容的一部分。
- 代价：回收站里的图片会一直占用 payload 体积，直到用户永久删除。这是「不自动清理」的直接结果，已在 spec 中说明。

### D4. 删除、恢复、永久删除都是 store 纯内存操作

`vault-store` 新增/修改：

```ts
deleteCredential(credentialId): boolean        // 改为软删除
restoreTrashEntry(entryId): boolean
purgeTrashEntry(entryId): void
emptyTrash(): void
```

- `deleteCredential`：trash 已满（5000）时返回 `false` 且不改数据；否则把凭据从 `credentials` 搬到 `trash` 头部（`deletedAt = nowIso()`），走既有 `updatePayload` 防抖保存。
- `restoreTrashEntry`：取出条目；若 `credentials` 中已存在同 id，给凭据生成新 id（`crypto.randomUUID()`）；分类 id 不存在 → `null`；标签 id 不存在 → 过滤掉；然后从 `trash` 移除并追加到 `credentials`。
- `purgeTrashEntry` / `emptyTrash`：从 `trash` 移除，随后 `pruneUnusedImages` 才会清理其图片。
- 理由：与既有 `updateCredential`/`deleteCredential` 一致，全部走 `updatePayload` 的 revision 递增与防抖保存，不引入新的保存链路。
- 返回值：`deleteCredential` 由 `void` 改为 `boolean`，让详情页在「回收站已满」时能提示而不是静默跳转。

### D5. 恢复冲突与分类/标签缺失的处理

- 同 id：生成新 id。用户确认过该策略；比「拒绝恢复」更少挫败，且凭据内容本身不冲突（id 只是内部标识）。
- 分类缺失：置 `categoryId = null`（未分类）。分类是可选关联，删除分类时既有逻辑本来就会把凭据置为未分类。
- 标签缺失：过滤掉不存在的 tagId。与导入合并时 `tagMap` 的既有行为一致。

### D6. 回收站页面

`src/renderer/src/routes/TrashPage.tsx`，路由 `/vault/trash`，侧边栏加入口（`DeleteOutlined`）。

- 列表按 `deletedAt` 倒序，展示凭据名称、删除时间（复用 `formatRelativeTime`）、账号项数量。
- 每行「恢复」「永久删除」；顶部「清空回收站」。
- 永久删除与清空都走 `Modal.confirm` 二次确认。
- 空状态用 `Empty` + 返回工作台按钮。
- 不展示密码、PIN、卡号、备注全文；列表项不渲染 `passwordHistory`。
- 凭据数量少，不做虚拟化（与 `SecurityAuditPage` 的虚拟化场景不同）。

### D7. 导出/导入剥离回收站

- 导出：`transfer.ts` 在 `createVaultContainer` 前用 `{ ...payload, trash: [] }`。
- 导入：`decryptImportFile` 返回前剥离 `trash`；`merge.ts` 的 `mergePayload`/`applyOverwrite` 同样忽略传入 payload 的 `trash`（`applyOverwrite` 直接重建 payload，需显式保留当前 `trash`）。
- 理由：用户确认「导出/导入不包含回收站」；否则已删除数据会扩散到别的密码库，且导入预览统计会包含已删除凭据。

### D8. 删除确认文案

`DeleteCredentialModal` 文案从「此操作不可撤销」改为「可在回收站中恢复」。`credential-management` 的 delta 已把该行为写入 spec。

## Risks / Trade-offs

- **payload 体积增长** → 回收站最多 5000 条，且图片随凭据保留；实际个人密码库的删除量远低于上限。永久删除后图片立即参与清理。
- **回收站里的秘密仍在加密 payload 内** → 与有效凭据同级，随锁定/关闭清空；不写日志、不进设置文件、不导出。
- **迁移后旧文件立即多出 `trash` 字段** → 走既有 `pre-migration` 备份与原子替换，失败保原文件。
- **恢复时生成新 id** → 若用户依赖外部引用该 id（当前没有），会断开；产品内没有跨凭据 id 引用。
- **`deleteCredential` 返回值变化** → 唯一调用方是详情页，需同步处理 `false` 分支。
- **回收站满时删除失败** → 提示文案需明确「先清理回收站」；这是 5000 上限的必然结果。

## Migration Plan

1. `VAULT_TARGET_SCHEMA_VERSION` 3 → 4，`vaultPayloadSchema.schemaVersion` 改为 `z.literal(4)`，`VAULT_SCHEMA_VERSION` 同步。
2. 新增 `migrateV3ToV4` 并在 `builtin.ts` 登记。
3. 旧文件解锁时走既有 `unlockVaultFile` 迁移分支：`pre-migration` 备份 → 内存迁移 → 校验 → 原子写回。
4. 回滚：还原 `schemaVersion` 与 `trash` 字段即可；已升级到 4 的文件不会被 3 版本代码读取（返回 `E_UNSUPPORTED_VERSION`），这是既有设计，需在发布说明中提示。

## Open Questions

无。回收站范围、自动清理、导出导入、恢复冲突均已与用户确认。