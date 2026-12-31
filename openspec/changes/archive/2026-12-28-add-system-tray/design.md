# Design

## 目标与约束

在不修改加密核心、容器格式与会话状态机的前提下，给主进程增加托盘服务，并调整窗口关闭语义。托盘本身不接触任何凭据数据，只读取会话状态枚举。

## 为什么菜单从状态枚举构造

`buildTrayMenu(status)` 与 `resolveTrayTooltip(status)` 的入参是 `SessionStatus` 联合类型，不是 `SessionSnapshot`。这样实现者在函数体内**无法**读取 `vaultName`、`filePath` 或 payload——「托盘不显示库名」这条约束被写进类型签名，而不是靠 review 提醒。

## 关闭拦截的四个判断

`window.on('close')` 的处理顺序不可调换：

1. `quitting` 为真 → 直接放行销毁。清理链执行到一半时必须让窗口能被销毁，否则进程卡在退出前。
2. `settingsService` 为空 → 放行。设置尚未加载时保持原有「关闭即退出」语义。
3. `closeToTray` 为 `false` → 放行，行为与改动前一致。
4. 其余情况 → `preventDefault()` 后 `hide()`。

判断被抽成纯函数 `resolveCloseAction({ quitting, closeToTray })`，四种组合各有单元测试，其中 `quitting: true` + `closeToTray: true` 是最容易写错的一项。

## 窗口单例

原实现里 `createMainWindow()` 的返回值没有被保存，`activate` 在窗口数为 0 时会再建一个。托盘需要长期持有窗口引用才能正确恢复，因此引入 `ensureMainWindow()` 单例，并在 `closed` 时清空引用。

`second-instance` 原先只处理 `isMinimized()`，窗口隐藏后唤不回。现在与托盘左键、`activate` 共用 `showMainWindow()`：先 `restore()`、再 `show()`、最后 `focus()`。

## 状态刷新挂在哪

`SessionService` 只有 `locked` / `lock-pending` / `save-error` 三个事件，没有通用状态变化事件。为托盘新增事件会改动核心安全模块，因此改为两处拼接：

- 订阅 `SESSION_EVENTS.locked`，覆盖自动锁定、休眠、锁屏这些不经 IPC 的路径；
- 在 IPC 层对 `vault:create` / `vault:open` / `vault:unlock` / `vault:lock` / `vault:close` 成功后通知托盘刷新，用 `notifyAfter` 包装，handler 抛错时不通知（异常路径不改变状态）。

`lock-pending` 不刷新菜单——那时库仍可解锁，菜单不应变化。

## 退出路径统一

托盘「退出」调用 `app.quit()`，与 `closeToTray = false` 的 × 走同一条 `before-quit` 清理链：剪贴板清零 → 自动备份器 dispose → 桥接 stop → 会话 dispose → 日志 flush。托盘在两条路径上都会被 dispose。

不使用 `window.close()` 或 `destroy()`：`destroy()` 不触发 `close` 事件，会绕过拦截直接销毁窗口，但也不会经过完整清理。

## 设置字段为何不提升版本

`SETTINGS_VERSION` 保持 2。`recoverSettings()` 逐字段读取，缺失字段直接取默认值，因此旧 `settings.json` 不需要迁移。提升版本号会触发既有的迁移分支，而那个分支的唯一动作是把 `openLastVaultOnStart` 强制设为 `true`，与本字段无关，反而引入不必要的写盘。

## 托盘失败的降级

`TrayService.start()` 抛错时把 `tray` 置为 `null`，应用退化为改动前的「关闭即退出」。这与 `BridgeServer` 启动失败的既有取舍一致：辅助能力失败不阻断桌面密码管理核心功能。成功与失败都写结构化日志（`tray.started` / `tray.failed`），前者让 E2E 能确认托盘真的创建成功，而不是静默降级后测试仍然通过。
