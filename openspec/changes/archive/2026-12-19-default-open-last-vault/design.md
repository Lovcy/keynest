# Design

## Context

`settings.json` 目前保存 `openLastVaultOnStart` 与 `lastVaultPath`，`SessionBridge` 在启动时已能按该值自动打开上次密码库。问题在于默认值长期为关闭，且旧文件已把它持久化为关闭。设置文件没有版本号，无法区分“用户主动关闭”和“旧默认值”。

## Goals / Non-Goals

**Goals:**

- 新安装默认进入上次密码库解锁页。
- 旧设置只迁移一次，之后尊重用户手动关闭。
- 上次密码库不可用时明确落到“打开密码库”页。

**Non-Goals:**

- 不自动解锁、不保存或代填主密码。
- 不改变 `.vault` 容器、加解密、会话 IPC 与安全边界。
- 不新增“选择默认密码库”管理界面。

## Decisions

### 用设置文件版本号实现一次性迁移

在 `settings.json` 根节点写入内部字段 `settingsVersion`（当前为 `2`），不进入 `AppSettings`、不通过 IPC 暴露。`SettingsService.load()` 读取时：

- 无文件：使用新默认值（开启），不落盘。
- 有文件且 `settingsVersion < 2` 或缺失：把 `openLastVaultOnStart` 设为开启，连同 `settingsVersion: 2` 原子写回；写入失败只保留内存值，不阻止启动。
- `settingsVersion >= 2`：完全按文件值处理，不再覆盖。

备选方案是新增 `openLastVaultOnStartMigrated` 布尔字段，语义等价但字段更多；版本号更利于以后继续迁移。直接改默认值而不迁移则对现有用户无效；每次启动强制开启又会覆盖用户关闭，均不采用。

### 启动失败用会话级回退标记路由

`SessionBridge.bootstrapSession()` 在自动打开失败时设置会话 store 的 `startupFallback: 'open-vault'`，并复用现有 `error` 存放固定提示。`EntryRedirect` 在 `welcome` 状态下优先跳转 `/open`；`applySnapshot` 会重置该标记，保证后续正常流程不受影响。`OpenVaultPage` 读取并展示该提示，用户重新选择文件成功后 `applySnapshot` 清除错误。

不采用在 `bootstrapSession` 内直接 `navigate` 的方式：启动函数位于路由组件之外，依赖注入导航会增加测试复杂度。

### 锁定页显示文件名

自动打开成功时 `vaultName` 仍为空（尚未解锁）。`LockedScreen` 在无 `vaultName` 时显示 `filePath` 的文件名，让用户确认当前库；不展示完整路径，避免不必要的信息暴露。

## Risks / Trade-offs

- [旧版本中主动关闭过该设置的用户会被迁移为开启] → 用户已确认接受；迁移只发生一次，之后手动关闭保持。
- [迁移写盘失败导致下次启动再次迁移] → 结果仍为开启，行为一致，不阻塞启动。
- [上次密码库失效后直接进入“打开密码库”页，用户可能意外] → 页面显示固定原因提示，且仍可从该页返回欢迎页或选择其他文件。

## Migration Plan

1. 升级后首次启动读取旧 `settings.json`，自动写入 `settingsVersion: 2` 并开启默认行为。
2. 回滚到旧版本时，旧代码忽略 `settingsVersion` 字段，不影响其读取。
