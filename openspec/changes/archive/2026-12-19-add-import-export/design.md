# Design

## Context

M5 已完成详情/卡片快捷操作与剪贴板清理。当前 `.vault` 容器、会话与原子保存已经稳定，但 `merge.ts` 仍是空占位；`vault:export`、`vault:decrypt-import`、`vault:create-safety-backup`、`vault:change-password` 与 `dialog:pick-import-file` 只在类型与 preload 中预留，主进程未注册；设置页仍是占位。`crypto.ts` 的 `createVaultContainer` 已支持传入既有 `dek`、`salt` 与 nonce，可复用做导出与改密重写。需求与流程见 `TECHNICAL_DESIGN.md` §7.5、§7.6、§8.3–§8.6、§5.8。

## Goals / Non-Goals

**Goals:**

- 用同一套 `.vault` 容器完成导出与导入，不新增文件格式或依赖。
- 导入覆盖与合并都在内存中生成最终 payload，再由既有 `vault:save` 原子写入。
- 冲突判定与合并在 `src/shared/merge.ts` 中做成纯函数，主进程与渲染进程共用。
- 改密复用现有 DEK，仅更换 salt/KEK 与 payload 重加密，保持当前会话解锁。
- 备份点、失败回滚与锁定拒绝都可由单元/集成测试验证。

**Non-Goals:**

- 不实现选择性导入、逐字段差异视图、CSV 导入、回收站。
- 不实现 M7 的应用级设置持久化与首页备份提醒条；本变更只更新 `lastExportedAt`。
- 不新增网络请求、云同步、自动上传或第三方加密库。
- 不改变 `.vault` 的 `containerVersion` 与 `schemaVersion`。

## Decisions

### 1. 导出复用 `createVaultContainer`，使用新 DEK 与 salt

**决定：** 主进程新增 `exportVaultFile({payload, targetPath, password, passwordMode, session})`。调用 `createVaultContainer({payload, password, vaultId: payload.vault.id, appVersion})` 生成新的 DEK、salt、nonce 与 Header，再用 `writeFileAtomic` 写入目标路径。

- `passwordMode = 'master'` 时，先用 `unlockVaultFile` 验证用户重新输入的主密码，并比较解出的 DEK 与会话 DEK；不匹配返回 `E_BAD_PASSWORD_OR_CORRUPT`。
- `passwordMode = 'custom'` 时直接使用自定义密码（schema 要求至少 8 字符）。
- 目标路径必须来自保存对话框授权，且不等于当前 `.vault` 路径。
- 成功返回 `{ exportedAt }`；渲染进程随后更新 `payload.vault.lastExportedAt` 并触发既有防抖保存。

**理由：** `createVaultContainer` 已封装 salt/KEK/DEK/Header/AAD 规则，避免为导出重写密码学代码；新 DEK 满足导出文件与主库密钥解耦的设计要求。

**替代方案：** 直接复制当前文件。放弃原因：导出文件会与主库共用密码与密钥材料，无法使用独立导出密码。

### 2. 导入解密在内存中完成，丢弃导入文件的 DEK

**决定：** 主进程 `decryptImportFile` 用 `readVaultFile` 读取授权路径，`unlockVaultContainer` 解密，`assertPayloadIntegrity` 校验图片与引用，计算 `{credentials, items, images}` 统计；最后对导入 DEK 执行 `fill(0)`，只返回 payload 与统计。

- 文件大小沿用 `VAULT_MAX_BYTES` 与 gzip `maxOutputLength` 限制。
- 错误统一为 `E_BAD_PASSWORD_OR_CORRUPT`、`E_UNSUPPORTED_VERSION`、`E_FILE_CORRUPT` 或 `E_INVALID_PAYLOAD`。
- `dialog:pick-import-file` 注册时授权路径；`vault:decrypt-import` 拒绝未授权路径。

**理由：** 主进程是唯一持有解密密钥的层；导入 DEK 不再需要，应立即清零。

**替代方案：** 把导入文件复制到临时位置再解密。放弃原因：增加磁盘明文/半成品风险，且现有读取函数已做外部修改检测。

### 3. 合并规则集中在共享纯函数

**决定：** 实现 `src/shared/merge.ts`：

- `canonicalUrlKey(raw)`：协议与 host 小写、去掉末尾斜杠、保留端口与路径、忽略 query/hash、忽略 `www.` 前缀；空值或非法网址返回 `null`。
- `normalizeAccountKey(item)`：用户名非空时用 NFKC + `trim()` + `toLocaleLowerCase('zh-CN')`；为空时用账号项名称的同一规范化结果。
- `detectImportConflicts(current, incoming)`：返回网站级与账号级冲突摘要（名称、host、账号数量、更新时间、打码用户名），不包含任何秘密。
- `applyOverwrite(current, incoming, { keepCurrentName })`：保留当前 `vault.id`、`createdAt`、`settings`，更新 `updatedAt`、`revision + 1`，按用户选择更新名称；其余数据整体替换。
- `mergePayload(current, incoming, plan, newId)`：注入 ID 生成函数，完成分类/标签名称复用、图片哈希复用、网站/账号冲突处理、ID 重映射、`（导入）` 后缀与默认项唯一性修正。

**理由：** 纯函数可用固定夹具覆盖 URL、账号、ID 重映射与默认项边界；渲染层只负责收集选择。

**替代方案：** 在主进程合并。放弃原因：需要把整个当前 payload 与冲突 UI 状态来回传输，且主进程不适合承载交互决策。

### 4. 覆盖导入保留当前会话设置

**决定：** 覆盖只替换业务数据与导入名称（或保留当前名称），保留当前 `vault.id`、`createdAt`、`settings` 与主密码。`autoLockMinutes`、`clipboardClearSeconds` 不随导入文件改变。

**理由：** 设置属于当前设备会话体验；M7 尚未提供设置界面，导入时静默改变自动锁定或剪贴板时长会造成安全预期落差。

**替代方案：** 完全采用导入 settings。若用户之后要求“完整恢复包括设置”，再以独立变更调整。

### 5. 同源备份与合并阻断由渲染层判定

**决定：** `decryptImportFile` 返回的 payload 与当前 payload 比较 `vault.id`：

- 相同且用户选择合并：阻止并显示 `E_IMPORT_SAME_VAULT` 固定文案“这是当前密码库自身的备份，建议使用覆盖”。
- 相同且用户选择覆盖：显示额外确认提示，确认后允许。

**理由：** 现有导入契约没有独立“应用导入”IPC，最终仍由 `vault:save` 写入；同源判断只影响 UI 分支，不需要新增通道。

### 6. 备份统一由主进程文件服务完成

**决定：** 新增 `src/main/services/backups.ts`：

- `createSafetyBackup(vaultPath, kind)`：`kind` 为 `pre-import` 或 `pre-rekey`，复制为同目录 `<base>.<kind>-<yyyyMMddHHmmss>.vault`，每种保留最近 3 份；复制前确认源文件存在且大小不超过上限。
- `refreshFallbackBackup(vaultPath)`：`.bak` 缺失或 mtime 早于 24 小时时复制为 `<vault>.bak`；会话级 `hasBackedUp` 标志保证每会话最多一次。
- 导入前由 `vault:create-safety-backup` 触发 `pre-import`，失败则中止导入；改密由主进程在写新容器前触发 `pre-rekey`，失败返回 `E_SAVE_FAILED`。

**理由：** 文件复制、保留数量与路径拼接属于主进程职责；渲染层只决定“何时需要备份”。

**替代方案：** 渲染层调用 `vault:save` 前备份。放弃原因：渲染层无法直接访问文件系统，也无法可靠判断备份失败。

### 7. 改密在会话内重包装，复用 DEK

**决定：** `SessionService.changePassword({ oldPassword, newPassword })`：

1. 校验状态为 `unlocked`，否则 `E_LOCKED`。
2. 用 `unlockVaultFile` 以旧密码解出 DEK，并用 `timingSafeEqual` 与当前会话 DEK 比较；失败返回 `E_BAD_PASSWORD_OR_CORRUPT`，不改文件。
3. 校验新密码最少 8 字符，否则 `E_INVALID_INPUT`。
4. 创建 `pre-rekey` 备份。
5. 调用 `createVaultContainer({ payload, password: newPassword, vaultId, dek: this.dek, appVersion })` 生成新 Header 与密文，检查外部修改后原子写入。
6. 更新会话 `header`、`snapshot`，保持 `dek`、`payload` 与 `unlocked` 状态。

**理由：** 只更换 KEK 与 salt 可避免重新处理业务数据关联；`createVaultContainer` 的 `dek` 参数正是为此设计。

**替代方案：** 生成新 DEK 再重新加密。放弃原因：没有安全收益，且会破坏“当前会话无需重新解锁”的体验。

### 8. IPC 与对话框契约

**决定：** 注册并校验：

- `dialog:pick-import-file`：只返回 `.vault` 路径并授权；取消返回 `null`。
- `dialog:pick-export-path`（新增）：保存对话框，默认文件名 `<密码库名称>-backup-<yyyyMMdd>.vault`，返回路径并授权；新增后同步 5 处契约。
- `vault:export`：校验解锁状态、`passwordMode`、密码长度、路径授权与目标不等于当前文件。
- `vault:decrypt-import`：校验解锁状态、路径授权与密码非空。
- `vault:create-safety-backup`：校验解锁状态，创建 `pre-import` 备份并返回路径。
- `vault:change-password`：schema 校验旧/新密码，调用会话改密。

新增共享 schema：`exportVaultInputSchema`、`decryptImportInputSchema`、`changePasswordInputSchema`。扩展 `ExportVaultInput` 增加 `passwordMode: 'master' | 'custom'`。

**理由：** 保持 `Result<T>` 与主进程二次校验约束；路径只来自对话框。

### 9. 渲染层使用单一导入导出对话框与设置页安全区块

**决定：**

- 首页标题区增加“导入 / 导出”按钮，打开 `TransferDialog`。
- `TransferDialog` 用步骤状态机：导出（安全提示、目标位置、密码方式、密码输入）或导入（安全提示、选择文件、密码、策略、冲突列表、确认、结果）。
- 冲突列表按网站分组，提供“全部保留当前 / 全部使用导入 / 全部两者保留”批量按钮；网站与账号各一个下拉。摘要只显示名称、host、账号数量、更新时间与打码用户名。
- 设置页从占位改为最小页面：返回按钮 + “密码库安全”卡片（修改主密码表单）+ “导入导出”入口；其余应用设置继续显示“将在后续增量实现”。
- 所有密码输入使用 AntD `Input.Password`；成功/失败使用固定文案，不拼接任何凭据值。

**理由：** 不等待 M7 设置页完整功能，也能提供可用的导入导出与改密入口；M7 可复用同一组件。

**替代方案：** 把入口全部放进设置页。放弃原因：M7 之前设置页仍是占位，用户难以发现导入导出。

### 10. 导入结果与统计不进入持久化

**决定：** 导入统计、冲突选择与对话框状态只存在于渲染层内存；不写 `.vault`、设置、日志或浏览器存储。应用导入后只通过 `vault:save` 写入最终 payload。

**理由：** 统计包含账号项数量等元数据，虽非秘密，但无持久化必要；保持数据模型不变。

## Risks / Trade-offs

- [合并使用 `www.` 前缀归一可能误合并不同业务站点] → 严格按 `TECHNICAL_DESIGN` D9 推荐值实现，并在 `canonicalUrlKey` 单元测试中覆盖 `www`、端口、路径、query 边界；后续可按用户反馈改为严格 host。
- [导出“使用主密码”需要重新输入，用户可能误以为直接用内存密钥] → 表单明确说明需重新输入当前主密码，错误时统一提示密码错误。
- [冲突 UI 复杂度高] → 先实现站点级 + 账号级逐项选择与三种批量操作，不做差异视图；纯函数测试覆盖所有策略组合。
- [备份文件占用磁盘] → 每种备份保留 3 份，`.bak` 每会话最多一次；路径与数量固定。
- [导入失败可能留下已创建的 pre-import 备份] → 备份先于写入；若后续保存失败，备份保留作为兜底，当前主文件不变。
- [改密后旧会话缓存] → 会话内只更新 header/snapshot，DEK 不变；下次解锁使用新 salt 与密码，旧密码验证失败。
- [超大导入文件耗尽内存] → 沿用 `VAULT_MAX_BYTES` 与 gzip `maxOutputLength`，超限返回固定损坏/不支持错误。

## Migration Plan

无数据迁移。`schemaVersion` 与 `containerVersion` 不变；导出文件与主库同构。回滚后已导出的文件仍可由旧版本“打开密码库”打开（同一容器格式），已修改的主密码继续有效；本次新增的备份文件是普通加密 `.vault` 副本。

## Open Questions

无。导入设置保留策略与备份保留数量已按设计默认值确定；如后续需要“完整恢复设置”或可配置备份数量，再单独变更。
