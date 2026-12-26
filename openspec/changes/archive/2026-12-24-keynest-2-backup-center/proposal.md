# Proposal

## Why

当前只有导出（`vault:export`）与三类安全备份（`pre-import`/`pre-rekey`/`pre-migration`，各留 3 份）。用户没有「随时手动备份」「查看最近备份」「验证备份能否打开」「从备份恢复」的完整路径；磁盘损坏或误操作后，除了手头的导出文件，没有可恢复的本地副本。阶段 3 补齐备份中心。

## What Changes

- 新增备份服务：与密码库同目录生成 `<库名>.backup-<时间>.vault`，保留最近 5 份。
- 自动备份：保存后延迟 5 分钟触发一次，仅在解锁期间运行；设置里可关闭（默认开启）。
- 手动备份：备份中心「立即备份」按钮。
- 备份验证：校验容器完整性 + 用备份密码解密 + payload schema 校验，返回备份时间、凭据/账号项/图片数量。
- 备份恢复：验证通过后，先把当前 vault 复制为 `pre-restore` 安全备份，再用备份文件原子替换，并以备份密码重新解锁当前会话；任一步失败保留原库。
- 新增 `/vault/backup` 备份中心页面与侧边栏入口：最近备份列表、校验状态、立即备份、恢复（分步确认）。
- 备份是原始加密文件副本，包含回收站内容；界面需说明「备份可能包含已删除数据」。
- 不改变 KDF、AEAD、密钥层级、AAD、nonce 规则与容器字节布局；payload schema 不变。

## Capabilities

### New Capabilities

- `backup-center`: 本地加密备份的生成、保留、验证与恢复。

### Modified Capabilities

- `app-settings`: 新增「自动备份设置」（开关与默认值）。

## Impact

- `src/main/services/backups.ts`：新增 `createBackup`、`listBackups`、`verifyBackup`、`restoreBackup`、自动备份调度与保留策略。
- `src/main/ipc/actions.ts`、`src/main/ipc/index.ts`、`src/shared/ipc-channels.ts`、`src/shared/types/ipc.ts`、`src/preload/index.ts`、契约测试：新增 `backup:list`、`backup:create`、`backup:verify`、`backup:restore` 四个通道（同步 5 处）。
- `src/shared/schemas/settings.ts`、`src/main/services/settings.ts`、`src/renderer/src/routes/SettingsPage.tsx`：`autoBackupEnabled`。
- `src/renderer/src/routes/BackupPage.tsx`（新增）、`App.tsx`、`VaultShell.tsx`、`global.css`。
- `src/renderer/src/stores/vault-store.ts`：恢复后重新加载 payload。
- 文档：`docs/ARCHITECTURE.md`、`TECHNICAL_DESIGN.md`。
- 不新增依赖；不改加密参数与容器格式。