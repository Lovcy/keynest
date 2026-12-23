# Design

## Context

当前 `src/main/services/settings.ts` 为空占位，`app:bootstrap` 固定返回 `DEFAULT_APP_SETTINGS` 与空最近列表，`settings:get/update` 通道存在但未注册；欢迎页没有最近密码库，首页没有备份提醒，设置页只有改密与导入导出。`AppSettings` 类型已包含 `theme`、`openLastVaultOnStart`、`lastVaultPath`、`recentVaults`、`backupReminderEnabled`，`VaultSettings` 已包含 `autoLockMinutes` 与 `clipboardClearSeconds`。见 proposal.md 的动机与 `specs/` 中的行为契约。

## Goals / Non-Goals

**Goals:**

- 用单个 `SettingsService` 完成 `settings.json` 的加载、逐字段容错、损坏隔离与原子保存。
- 让应用设置、最近密码库与启动行为跨重启保持，并保持离线与无敏感信息。
- 让密码库安全设置在解锁状态下即时生效，同时沿用既有 payload 保存链路。
- 备份提醒只做本地计算，关闭状态仅存在于当前应用运行期间。

**Non-Goals:**

- 不实现深色主题、窗口位置/尺寸持久化、托盘或系统通知。
- 不新增在线同步、遥测、自动备份或自动上传。
- 不改变 `.vault` 容器格式或 `schemaVersion`。
- 不把最近密码库选择做成独立页面或搜索；最多 5 条，直接列在欢迎页。

## Decisions

### 1. `SettingsService` 使用注入路径，便于单测与便携模式

**决定：** 新增 `src/main/services/settings.ts`，构造参数为 `{ filePath }`；主进程启动时按以下顺序解析路径：

1. 存在 `process.env.PORTABLE_EXECUTABLE_DIR` 时使用 `<dir>/data/settings.json`；
2. 否则使用 `app.getPath('userData')/settings.json`。

服务提供 `load()`、`get()`、`update(patch)`、`recordRecentVault(path)`、`forgetRecentVault(path)`、`isRecentVaultPath(path)` 与 `getLastVaultPath()`。`app.whenReady` 中先 `await load()` 再注册 IPC 与创建窗口。

**理由：** 注入 `filePath` 让测试使用临时目录，不依赖 Electron `app`；便携版与安装版差异集中在路径解析。

**替代方案：** 在渲染层用 localStorage 保存设置。放弃原因：违反“设置在主进程持久化”的边界，且无法与启动行为、最近路径授权共享同一数据源。

### 2. 逐字段容错，整体无法解析时隔离文件

**决定：** 读取时先 `JSON.parse`；解析失败则把文件重命名为 `settings.json.corrupt-<yyyyMMddTHHmmss>` 并使用默认值。解析成功但字段非法时，对每个已知字段单独 `safeParse`，非法或缺失的字段回退对应默认值，未知字段丢弃。`recentVaults` 过滤非字符串与超长路径、去重后截取前 5 条。

**理由：** 单个字段损坏不应让用户丢失全部偏好；隔离文件保留现场且不阻止启动。

**替代方案：** 整个对象 `safeParse` 失败即重置全部字段。放弃原因：一个非法主题值会清空最近密码库与启动设置，体验与可恢复性较差。

### 3. 设置更新只接受用户可编辑字段

**决定：** 共享新增 `src/shared/schemas/settings.ts`：

- `themeSchema = z.enum(['light', 'system'])`
- `settingsPatchSchema = z.object({ theme?, openLastVaultOnStart?, backupReminderEnabled? }).strict()`

`settings:update` 只接受这三个字段；`lastVaultPath`、`recentVaults`、`windowBounds` 由主进程内部维护，渲染进程不能直接改写。`settings:forget-recent` 接受 `{ path }`，只在路径存在于当前列表时移除。写入采用同目录临时文件、fsync、rename；成功后才更新内存并返回完整设置，失败返回 `E_SAVE_FAILED`。

**理由：** 限制可写面可防止渲染层伪造最近路径或任意文件定位；原子写入避免半截 JSON。

**替代方案：** 允许渲染层提交完整 `AppSettings`。放弃原因：最近路径属于路径授权来源，必须由主进程根据真实成功打开事件维护。

### 4. 最近密码库由主进程在创建/打开成功后记录

**决定：** `vault:create` 与 `vault:open` handler 在业务成功后调用 `recordRecentVault(path)`：使用 Windows 下大小写不敏感的规范化键去重，把路径移到首位，截取 5 条，并更新 `lastVaultPath`。路径授权除既有对话框 grant 外，还接受 `settingsService.isRecentVaultPath(path)`，因此从最近列表打开无需重新选择文件。

**理由：** “最近使用”必须与真实成功事件一致；把最近列表作为授权来源符合 AGENTS 对路径来源的约定。

**替代方案：** 渲染层在成功后调用 `settings:update` 写入路径数组。放弃原因：与上一条“可写面限制”冲突，且可能记录尚未成功打开的文件。

### 5. 启动自动打开在渲染层执行，失败静默回退欢迎页

**决定：** `SessionBridge` 在 bootstrap 后读取设置：若 `openLastVaultOnStart` 为真、`lastVaultPath` 非空且当前仍为 `welcome`，调用 `vault.open({ path })`。成功则把会话置为 `locked` 并交由既有路由跳转到 `/locked`；失败则保持欢迎页，在 session store 写入固定错误供欢迎页提示，不自动尝试最近列表中的其他路径。

**理由：** 主进程无法在窗口尚未加载时安全跳转路由；渲染层已有会话快照与路由守卫，复用成本最低。

**替代方案：** 主进程启动时直接 `session.open()`。放弃原因：窗口重载/恢复逻辑与会话状态会分叉，且错误无处展示。

### 6. 最近密码库在欢迎页展示，移除操作独立通道

**决定：** 欢迎页在按钮下方展示最多 5 条最近记录（文件名 + 目录，不展示完整 URL 等业务内容）。点击记录调用 `vault.open` 后进入 `/open` 的锁定表单；打开失败时显示固定错误并提供“移除记录”。移除调用 `settings:forget-recent` 并刷新设置。新增通道同步 5 处契约。

**理由：** 复用现有打开/解锁页面，避免复制解锁逻辑；独立通道保持 `settings:update` 的字段限制。

**替代方案：** 复用 `settings:update` 传 `recentVaults` 数组。放弃原因：渲染层可伪造列表，破坏路径授权边界。

### 7. 应用设置由新增 settings store 管理，主题在 App 层应用

**决定：** 新增 `src/renderer/src/stores/settings-store.ts`，保存 `AppSettings`、加载状态与 `update(patch)`；`SessionBridge` bootstrap 后用 `app:bootstrap` 结果初始化。`App.tsx` 读取 `theme`，对 `light` 与 `system` 均使用现有浅色算法（M7 不提供深色 token），并在 `document.documentElement` 标记解析后的主题，设置页切换后立即生效。`settings:update` 成功才更新 store，失败保留旧值并显示错误。

**理由：** 设置是跨页面共享状态；单一 store 避免设置页与欢迎页各自请求。

**替代方案：** 设置页局部状态。放弃原因：主题与启动行为需要 App 级与欢迎页读取。

### 8. 密码库设置沿用 payload 保存，主进程在保存成功后同步计时器

**决定：** 设置页在解锁状态直接通过 `vault-store.updatePayload` 修改 `payload.vault.settings`，触发既有 `revision + 1` 与防抖 `vault:save`。`SessionService.performSave` 成功后比较保存前后的 `autoLockMinutes`：变化时更新内部值并重启自动锁定计时器；剪贴板时长由既有 `getClipboardClearSeconds()` 从最新 payload 读取，因此后续复制自动使用新值。已安排的剪贴板清除任务不取消，按原到期时间执行。

**理由：** 不新增“更新设置”IPC，复用保存链路的原子性、外部修改检测与错误反馈；计时器同步放在保存成功后，避免未落盘设置影响锁定策略。

**替代方案：** 新增 `vault:update-settings` 通道。放弃原因：重复保存逻辑与契约面，收益低。

### 9. 备份提醒用共享纯函数计算，关闭状态放入 ui-store

**决定：** 新增 `src/shared/backup-reminder.ts`：

- `getBackupStatus(payload)` → `{ lastExportedAt, updatedAt, hasUnbackedChanges }`；
- `shouldShowBackupReminder({ payload, enabled, now, dismissed })`，阈值为常量 `BACKUP_REMINDER_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000`。

`ui-store` 增加 `backupReminderDismissed` 与 `dismissBackupReminder()`，不随搜索筛选重置，也不写入任何持久化；应用重启后自然恢复为 `false`。首页在条件满足时显示提醒条，提供“去导出”（打开既有 `TransferDialog`）与关闭；设置页始终展示备份状态。

**理由：** 纯函数可用固定时间覆盖“从未导出、7 天内、超过 7 天、导出后修改”等边界；关闭状态仅内存满足已确认的“仅本次会话隐藏”。

**替代方案：** 持久化关闭时间。放弃原因：用户已明确选择仅本次会话隐藏，避免设置文件增加易过期字段。

### 10. 首页提醒条与设置页状态复用同一计算

**决定：** `HomePage` 与 `SettingsPage` 都从 `vault-store.payload` 调用 `getBackupStatus`；首页额外读取 `settings.backupReminderEnabled` 与 ui-store 的关闭标记。设置页时间使用 `toLocaleString('zh-CN')`，从未导出显示“从未导出”。

**理由：** 单一计算来源避免两处判断不一致；展示内容不包含凭据字段。

## Risks / Trade-offs

- [`settings.json` 记录最近密码库绝对路径，暴露文件位置] → 文件只保存在本机用户目录，不含凭据或密钥；路径授权仍要求路径存在于列表或来自对话框。
- [最近列表中的文件被移动] → 打开失败时提示并允许移除记录，不自动扫描磁盘。
- [主题“跟随系统”在当前浅色 UI 下无可见差异] → 设置值与启动应用仍可验证；深色样式留到后续变更，界面注明。
- [保存密码库设置会立即增加 revision 并可能让首页出现未备份提醒] → 这是“存在未备份修改”的正确表现；用户可导出消除提醒。
- [自动锁定从 15 分钟改为 5 分钟时可能立即触发] → 保存成功后按新值重新计算 `lastActivityAt` 起点，避免刚修改就锁定；具体为保留当前最后活动时间并重启计时检查。
- [主进程与渲染层设置状态短暂不一致] → 所有更新以主进程成功写入为准，失败时渲染层保留旧值。

## Migration Plan

无数据迁移。首次运行没有 `settings.json` 时使用默认值，首次修改才创建文件；已存在的文件按逐字段容错读取，未知字段在下次保存时丢弃。回滚到旧版本时忽略多出的设置字段，`.vault` 与最近列表不影响密码库文件本身。

## Open Questions

无。最近库范围、提醒关闭方式与主题范围已由用户确认。
