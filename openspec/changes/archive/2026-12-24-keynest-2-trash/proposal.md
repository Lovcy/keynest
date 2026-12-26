# Proposal

## Why

当前删除凭据是硬删除：确认后凭据、账号项与密码历史立即从 payload 消失，误删无法找回。2c 引入密码历史后，删除会连带丢掉用户刚积累的历史价值；个人密码库里的凭据往往对应真实账号，误删代价高。需要一个可恢复的删除路径。

## What Changes

- payload 新增顶层 `trash: TrashEntry[]`，`TrashEntry = { id, credential, deletedAt }`；`schemaVersion` 3 → 4，内置 3→4 迁移只为旧 payload 补空数组。
- 删除凭据改为软删除：整条凭据（含账号项、密码历史、备注、图片引用）移入回收站；首页、搜索、安全检测、最近使用不再出现。
- 新增 `/vault/trash` 回收站页面：列表、恢复、永久删除、清空回收站；侧边栏加入口。
- 恢复时若同 id 凭据已存在（例如导入产生），为恢复出的凭据生成新 id；原分类已删除时置为未分类，原标签已删除时忽略。
- 永久删除单条与清空回收站都需二次确认；只有永久删除后，图片引用才重新参与「未引用即清理」。
- 导出文件不包含回收站内容；导入时忽略文件中的回收站内容。
- 删除确认文案从「此操作不可撤销」改为「可在回收站恢复」。
- **BREAKING**（数据格式）：payload `schemaVersion` 升到 4，旧版本代码打开 4 版本文件会返回 `E_UNSUPPORTED_VERSION`。

## Capabilities

### New Capabilities

- `trash`: 回收站的软删除、恢复、永久删除、容量上限与「默认不自动清理」边界。

### Modified Capabilities

- `credential-management`: 「删除凭据确认」由硬删除改为移入回收站。
- `vault-transfer`: 「加密导出」不包含回收站；「导入解密与校验」忽略回收站内容。

## Impact

- `src/shared/types/vault.ts`、`src/shared/schemas/vault.ts`：`TrashEntry`、`payload.trash`、`schemaVersion = 4`。
- `src/shared/migrations/v3-to-v4.ts`、`builtin.ts`、`index.ts`：3→4 迁移与目标版本常量。
- `src/shared/payload-integrity.ts`：图片引用扫描纳入回收站中的凭据。
- `src/shared/merge.ts`：合并导入时忽略传入 payload 的 `trash`。
- `src/main/services/transfer.ts`：导出前剥离 `trash`，导入返回前剥离 `trash`。
- `src/renderer/src/stores/vault-store.ts`：`deleteCredential` 改软删除；新增 `restoreTrashEntry`、`purgeTrashEntry`、`emptyTrash`。
- `src/renderer/src/routes/TrashPage.tsx`（新增）、`App.tsx`、`VaultShell.tsx`、`DeleteCredentialModal.tsx`、`CredentialDetailPage.tsx`。
- 文档：`docs/ARCHITECTURE.md`、`TECHNICAL_DESIGN.md`。
- 不新增 IPC 通道；不改 KDF、AEAD、密钥层级、AAD、nonce 规则与容器字节布局。