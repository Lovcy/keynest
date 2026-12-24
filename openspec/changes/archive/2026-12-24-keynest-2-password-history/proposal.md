# Proposal

## Why

2.0 的 P0 需要密码历史：用户改密码后经常需要找回旧值（例如某站点还没同步改、或改完发现新密码记不住），当前实现一旦保存就永久丢失旧密码。历史值必须与其他凭据一样只存在于加密 payload 内，且不能因为导入、恢复或误操作而丢失。

## What Changes

- payload schema 从 2 升级到 3：`CredentialItem.passwordHistory`，每个账号项最多保留最近 10 条。
- 新增迁移 `2 → 3`：为每个账号项补 `passwordHistory: []`，幂等，失败保留原文件。
- 新增 `src/shared/password-history.ts` 纯函数：追加历史、裁剪到上限、恢复时替换。
- 三条路径记录旧密码：表单保存改密、导入合并「使用导入值」覆盖、从历史恢复。
- 凭据详情新增「密码历史」区块：查看、复制、恢复。
- 银行卡 PIN 不记历史（与既有 PIN 口径一致）。
- 不新增 IPC 通道；加密参数、AAD、nonce 规则与容器格式不变。

## Capabilities

### New Capabilities

- `password-history`: 定义密码历史的记录时机、容量、查看/复制/恢复，以及导入合并与删除时的边界。

### Modified Capabilities

（无）

## Impact

- 新增：`src/shared/password-history.ts`、`src/shared/migrations/v2-to-v3.ts`、`src/renderer/src/components/credentials/PasswordHistoryPanel.tsx`、对应测试。
- 修改：`src/shared/types/vault.ts`、`src/shared/schemas/vault.ts`、`src/shared/migrations/index.ts`、`src/shared/merge.ts`、`src/renderer/src/stores/vault-store.ts`、`src/renderer/src/routes/CredentialDetailPage.tsx`。
- 无新依赖；无容器格式与加密参数变更；`VAULT_TARGET_SCHEMA_VERSION` 由 2 升到 3。