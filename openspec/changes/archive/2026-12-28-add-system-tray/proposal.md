# Proposal

## Why

当前窗口关闭即退出：`window-all-closed` 在非 macOS 平台直接调用 `app.quit()`。用户想临时离开时点右上角 ×，进程连同密码库会话一起结束，下次必须重新启动并再次输入主密码。对于把钥匣当作常驻凭据工具的用户，这种重复解锁成本高，也让「自动锁定」的实际保护窗口被频繁重置。

## What Changes

- 新增**系统托盘**：应用启动后托盘图标常驻，提供「打开主窗口」「锁定密码库」「退出」三个入口。
- 托盘菜单随会话状态变化：`unlocked` 时出现「锁定密码库」，其余状态不渲染该项（不是置灰）。
- 托盘悬停提示只显示应用名与会话状态（未打开密码库 / 已锁定 / 已解锁），**不显示密码库名称、路径或任何凭据信息**。
- 左键单击托盘图标显示并聚焦主窗口。
- 关闭窗口（×）的行为由新增设置 `closeToTray` 控制：默认 `true`，隐藏窗口而非退出。
- 退出路径统一：托盘「退出」与 `closeToTray = false` 时的 × 都经过既有 `before-quit` 清理链（剪贴板清零 → 自动备份器 dispose → 桥接 stop → 会话 dispose → 日志 flush）。
- 修复既有缺陷：`second-instance` 原先只处理最小化窗口，无法唤回隐藏窗口；改为统一的窗口恢复路径。
- **BREAKING（行为）**：启用托盘后 `window-all-closed` 不再必然触发退出。

## Capabilities

### New Capabilities

- `app-tray`: 托盘图标、按会话状态变化的菜单、窗口隐藏与恢复、托盘退出与其他退出路径的统一清理。

### Modified Capabilities

- `app-settings`: 新增 `closeToTray` 布尔字段（默认 `true`），沿用既有逐字段容错恢复，不提升 `SETTINGS_VERSION`。

## Impact

- 主进程：新增 `src/main/tray.ts`；改造 `src/main/index.ts`（窗口单例、关闭拦截、托盘装配、退出清理）；`src/main/services/settings.ts` 字段白名单。
- 共享层：`src/shared/types/settings.ts`、`src/shared/constants.ts`、`src/shared/schemas/settings.ts`。
- 渲染进程：`SettingsPage.tsx` 新增开关。
- IPC：**不新增通道**，复用 `settings:get` / `settings:update`。
- 数据模型：`VaultPayload`、`.vault` 容器、`VAULT_SCHEMA_VERSION` 均不变；`settings.json` 新增一个非敏感布尔字段。
- 依赖：无新增依赖，只用 Electron 内置 `Tray` / `Menu`。
- 测试：菜单状态矩阵、设置容错、窗口关闭决策的单元测试；窗口显隐与设置持久化的 E2E。
- 文档：`docs/features/system-tray/` 下 5 份。

## Out of Scope

- 开机启动（写 Windows 注册表 Run 键）单独一批处理。
- 托盘图标的状态配色或角标。
- 托盘内展示或操作凭据。
- macOS 菜单栏的额外处理。
