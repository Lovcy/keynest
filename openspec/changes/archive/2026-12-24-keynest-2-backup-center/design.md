# Design

## Context

现有备份能力只有三处：`createSafetyBackup(vaultPath, kind)` 生成 `<库名>.<kind>-<时间>.vault` 并各保留 3 份（`pre-import`/`pre-rekey`/`pre-migration`）；`refreshFallbackBackup` 维护 `<vault>.bak`（每会话最多刷新一次）；`vault:export` 用新 DEK 重新加密导出。

`SessionService` 已持有跨进程锁、自动锁定定时器与 `dispose()` 生命周期；`vault:save` 由 `handlers.save` → `session.save(payload)` 完成。设置服务 `SettingsService` 只保存非敏感字段，读取时逐字段容错。

用户已确认：自动备份在保存后延迟 5 分钟触发、保留 5 份；备份与密码库同目录；恢复覆盖当前密码库；验证做完整校验（容器 + 解密 + schema）。

## Goals / Non-Goals

**Goals:**

- 备份中心：生成、列出、验证、恢复本地加密备份。
- 自动备份：保存后延迟 5 分钟触发，保留 5 份，可关闭。
- 恢复失败不破坏原库，恢复后当前会话可用备份密码继续解锁。
- 备份与恢复完全本地，不发起网络请求。

**Non-Goals:**

- 不改 payload schema、KDF、AEAD、密钥层级、AAD、nonce 与容器格式。
- 不做云备份、异地备份、增量备份、备份加密密码独立设置。
- 不做备份文件的自动校验（只在用户点击验证时校验）。
- 不修改 `backup-reminder` 的「导出」语义（见 Risks）。

## Decisions

### D1. 备份文件命名与位置

`<库名>.backup-<YYYYMMDDHHmmssSSS>.vault`，与密码库同目录。复用 `backups.ts` 的 `backupBasePath` 与 `pruneBackups`。

- 理由：与既有安全备份同一命名体系，便携版无需额外目录授权；用户用文件管理器也能找到。
- 备选：用户选择的备份目录 —— 否决，需要新增设置字段与目录授权，且便携版场景复杂。

### D2. 备份是原始加密文件副本

`createBackup` 用 `fs.copyFile` 复制当前 `.vault` 文件，不做解密再加密。

- 理由：备份的目标是「原样可恢复」，重新加密会引入新的失败面；原始副本也保留回收站与密码历史。
- 代价：备份包含已删除数据（回收站），界面需说明。
- 备份期间持有会话的跨进程锁（同进程可重入），避免与 `writeFileAtomic` 的 rename 竞争。

### D3. 保留策略

每个密码库保留最近 5 份 `backup-` 前缀文件，按文件名时间戳升序删除最旧的。

- 理由：固定份数比按天数更可控；5 份覆盖「最近几次大改」。
- 安全备份（`pre-*`）的保留策略不变，仍为各 3 份。

### D4. 自动备份调度放在主进程

新增 `AutoBackupScheduler`：

- `schedule(vaultPath)`：清除旧定时器，设 5 分钟定时器；触发时若 `autoBackupEnabled` 且会话仍解锁且路径未变，则 `createBackup`。
- `cancel()`：锁定/关闭/退出时清除。
- 由 `handlers.save` 在 `session.save` 成功后调用 `schedule`；`SessionService.lock/close/dispose` 调用 `cancel`。

- 理由：主进程持有锁与会话生命周期，定时器不会因渲染进程刷新而丢失；备份不写回 payload，因此不会形成「备份 → 保存 → 再备份」的循环。
- 备选：渲染进程 `setTimeout` —— 否决，刷新或切换路由会丢失计时。

### D5. 验证 = 容器完整性 + 解密 + schema

`verifyBackup({ path, password })`：

1. 校验路径属于当前密码库目录且匹配 `backup-` 命名。
2. `unlockVaultFile(path, password, undefined, { migrate: false })` —— 复用既有容器解析、AEAD 认证与 `vaultPayloadSchema` 校验。
3. 返回 `{ createdAt, stats: { credentials, items, images } }`，清零 DEK。

- 理由：`migrate: false` 保证验证不写盘；复用既有解锁链路意味着验证通过与真正打开使用同一套判定。
- 失败映射：`E_BAD_PASSWORD_OR_CORRUPT` / `E_UNSUPPORTED_VERSION` / `E_FILE_CORRUPT` 原样返回。

### D6. 恢复流程

`restoreBackup({ path, password })`：

1. 验证备份（同 D5），拿到 payload 与统计。
2. `createSafetyBackup(currentVaultPath, 'pre-restore')`。
3. 读取备份字节，`writeFileAtomic(currentVaultPath, bytes)`。
4. `session.reloadAfterRestore(password)`：`unlockVaultFile(currentVaultPath, password)` 后 `applyUnlocked`，返回新 payload。
5. 若第 4 步失败：把 `pre-restore` 备份原子写回，返回错误。

- 理由：先验证再替换，保证写入的一定是可解锁的文件；`pre-restore` 备份是最后兜底；原子替换保证任一时刻文件完整。
- 备选：恢复后强制重新解锁 —— 否决，用户刚输入过密码，再要求一次是多余的摩擦。

### D7. 备份路径授权

备份路径必须满足：与当前会话的 vault 同目录、文件名匹配 `<base>.backup-*.vault`。不通过则 `E_INVALID_INPUT`。

- 理由：渲染进程不应能读取任意路径；备份列表由主进程生成，路径来源可信，但仍需二次校验。

### D8. IPC 通道

| 通道 | 入参 | 返回 |
| --- | --- | --- |
| `backup:list` | 无 | `BackupInfo[]` |
| `backup:create` | 无 | `BackupInfo` |
| `backup:verify` | `{ path, password }` | `BackupVerifyResult` |
| `backup:restore` | `{ path, password }` | `BackupRestoreResult` |

全部要求会话处于解锁态（`backup:list` 除外，锁定态返回空数组），全部返回 `Result<T>`，主进程 zod 二次校验。

### D9. 设置项 `autoBackupEnabled`

`src/shared/types/settings.ts` 的 `AppSettings` 新增 `autoBackupEnabled: boolean`；`src/shared/schemas/settings.ts` 的 `appSettingsSchema` 与 `appSettingsFieldSchemas` 同步，`settingsPatchSchema` 允许渲染进程修改；`src/shared/constants.ts` 的 `DEFAULT_APP_SETTINGS` 设为 `true`；`src/main/services/settings.ts` 的 `SETTINGS_FIELDS` 加入该字段，否则 `recoverSettings` 不会读取它。读取时字段缺失或损坏回退默认值，无需提升 `SETTINGS_VERSION`。

- 理由：自动备份会持续占用磁盘，用户需要关闭入口；默认开启保证新装用户有本地副本。

### D10. 备份中心界面

`/vault/backup`，侧边栏加入口。页面结构：

- 顶部：「立即备份」按钮 + 自动备份状态说明。
- 列表：按时间倒序，显示备份时间、文件大小、校验状态（未校验/已通过/失败）。
- 每行：「验证」「恢复」。
- 验证：弹窗输入备份密码 → 调用 `backup:verify` → 显示统计。
- 恢复：弹窗输入密码 → 验证 → 显示目标密码库与备份时间 → 二次确认 → 调用 `backup:restore` → 成功后刷新 payload。

- 理由：与回收站页面同一套布局与交互模式；恢复分步确认符合设计文档 §05 的要求。

## Risks / Trade-offs

- **备份占用磁盘** → 每个密码库最多 5 份，单份受 `VAULT_MAX_BYTES` 限制；用户可手动删除备份文件。
- **自动备份有 5 分钟窗口** → 保存后立刻关机可能没有最新备份；这是「延迟触发」的固有代价，手动备份可弥补。
- **备份包含回收站内容** → 与「备份是原始副本」一致；界面明确说明，永久删除不会清理历史备份。
- **恢复覆盖当前库** → `pre-restore` 安全备份兜底；恢复前完整验证备份可解锁。
- **`backup-reminder` 仍按导出计算** → 自动备份存在时首页仍可能提示「存在未备份修改」。本增量不改该语义，避免把「导出」与「本地备份」混为一谈；如需合并，另开变更。
- **备份列表在锁定态为空** → 锁定态不读取目录，避免在锁屏界面暴露文件信息。

## Migration Plan

无 payload schema 变更。部署步骤：

1. 新增备份服务与 IPC 通道（同步 5 处：通道常量、IPC 类型、preload、主进程 handler、契约测试）。
2. 新增设置字段 `autoBackupEnabled`，旧 `settings.json` 缺字段时回退默认 `true`。
3. 新增备份中心页面与侧边栏入口。

回滚：移除备份中心代码、IPC 通道与设置字段即可；已生成的备份文件是普通 `.vault` 文件，回滚后仍可用「打开密码库」手动打开。

## Open Questions

无。自动备份触发、保留份数、备份位置、恢复语义与验证程度均已与用户确认。