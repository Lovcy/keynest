# 系统托盘 · 需求文档

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **文档状态**：需求已确认，待写技术设计
- **上游依据**：`docs/roadmap/KEYNEST_2.0_ROADMAP.md` §5、`docs/REQUIREMENTS.md` v0.2、`AGENTS.md`
- **对应 OpenSpec change**：待创建（`add-system-tray`）

---

## 1. 背景

当前 KeyNest 的窗口关闭即退出：`src/main/index.ts` 的 `window-all-closed` 在非 darwin 平台直接调用 `app.quit()`。用户想临时离开时点右上角 ×，程序连同密码库会话一起结束；下次使用必须重新双击图标、重新输入主密码。

本增量增加 Windows 系统托盘支持：关闭窗口默认只隐藏窗口，进程与密码库会话继续驻留，托盘提供「打开 / 锁定 / 退出」三个入口。**本阶段不改变加密核心、容器格式与会话模型。**

---

## 2. 现状（实测，非文档转述）

| 维度 | 实测结论 | 证据 |
| --- | --- | --- |
| 窗口关闭 | `window-all-closed` 非 darwin 直接 `app.quit()` | `src/main/index.ts:190` |
| 退出清理 | `before-quit` 内五步：剪贴板清零 → 备份调度器 dispose → 桥接 stop → 会话 dispose → logger flush；用模块级 `quitting` 防重入 | `src/main/index.ts:166` |
| 窗口单例 | 只有 `createMainWindow()`，返回的窗口未保存引用；`activate` 时若窗口数为 0 则重建 | `src/main/index.ts:159`、`src/main/window.ts:5` |
| 二次启动 | `second-instance` 取 `getAllWindows()[0]`，`isMinimized()` 时 `restore()` 后 `focus()`；**不处理已隐藏窗口** | `src/main/index.ts:65` |
| 托盘 | 全仓库无 `Tray` 使用，无托盘图标资源 | `grep -r "Tray"` 无结果 |
| 图标资源 | `resources/icon.png` 存在，经 `resolveWindowIconPath` 解析 | `src/main/window-options.ts:23` |
| 应用菜单 | 打包时 `setApplicationMenu(null)`，托盘将是唯一的全局入口 | `src/main/security.ts:71` |
| 会话事件 | 只有 `locked` / `lock-pending` / `save-error`，**没有通用状态变化事件** | `src/main/services/session.ts:37` |
| 会话状态赋值 | 6 处：`bootstrap→welcome`、`create→welcome`、`open→locked`、`close→welcome`、`unlock→unlocked`、`lock→locked` | `session.ts:102/140/174/279/386/452` |
| 设置读写 | 逐字段 zod 容错恢复，单字段损坏只回退该字段 | `src/main/services/settings.ts:355` |
| 设置版本 | `SETTINGS_VERSION = 2`，`appSettingsSchema` 为 `.strict()` | `settings.ts:30`、`src/shared/schemas/settings.ts:39` |
| 休眠/锁屏 | `powerMonitor` 的 `suspend` / `lock-screen` 立即锁定 | `src/main/services/power-monitor.ts:8` |

### 关键现状风险

`window-all-closed` 的语义会因为托盘而改变：启用后关闭窗口是**隐藏**而非销毁，该事件不再触发。目前仓库中只有退出路径依赖它，影响可控，但实现时必须逐处确认。

---

## 3. 目标

1. Windows 系统托盘常驻，关闭窗口默认不退出程序。
2. 托盘提供恢复到前台、快速锁定、彻底退出三个入口。
3. 窗口隐藏期间，自动锁定、休眠锁定、锁屏锁定与自动备份调度**保持原有语义**。
4. 不改变加密核心、`.vault` 容器格式、IPC 安全边界与会话状态机。
5. 既有用户无感升级：旧 `settings.json` 缺少新字段时回退默认值。

---

## 4. 术语

| 术语 | 定义 |
| --- | --- |
| 隐藏到托盘 | 调用 `BrowserWindow.hide()`，窗口不销毁，进程、会话与定时器继续运行。 |
| 恢复窗口 | 调用 `show()` + `focus()`，窗口回到前台。 |
| 退出 | 走既有 `before-quit` 清理链后结束进程。 |
| 托盘会话状态 | 从 `SessionService.getSession().status` 派生的 `未打开 / 已锁定 / 已解锁` 三态。 |

---

## 5. 已确认决策（2026-12-28 用户确认）

| 编号 | 决策 | 结论 |
| --- | --- | --- |
| D1 | 点击 × 的行为 | **由设置项控制**，新增 `closeToTray`，默认 `true`（隐藏到托盘） |
| D2 | 托盘右键菜单 | **打开主窗口 / 锁定密码库 / 退出** |
| D3 | 开机启动 | **本期不做**（涉及写注册表 Run 键，单独一批） |
| D4 | 托盘提示文字 | **只显示应用名与状态**，不显示密码库名称 |
| D5 | 左键单击托盘图标 | 恢复并聚焦窗口（默认假设，已写入 FR-TR-003） |

---

## 6. 功能需求

### FR-TR-001 托盘常驻

应用进入就绪状态后 SHALL 创建托盘图标并持续存在，直到应用退出。托盘图标 SHALL NOT 因主窗口关闭或隐藏而销毁。

#### Scenario: 启动即出现托盘图标
- **WHEN** 应用完成初始化并创建主窗口
- **THEN** 系统托盘出现图标，右键可用

#### Scenario: 托盘创建失败
- **WHEN** 托盘图标或菜单创建抛错
- **THEN** 应用继续启动，窗口功能不受影响，错误只写入结构化日志

### FR-TR-002 托盘右键菜单

托盘 SHALL 提供右键菜单，菜单项随会话状态动态变化。

| 会话状态 | 菜单项 |
| --- | --- |
| `boot` / `welcome`（未打开密码库） | 打开主窗口、退出 |
| `locked` | 打开主窗口、退出 |
| `unlocked` | 打开主窗口、锁定密码库、退出 |

菜单项 SHALL NOT 展示密码库名称、文件路径、凭据数量或任何凭据内容。「锁定密码库」在未解锁状态下 SHALL **不出现**，而非置灰。

#### Scenario: 未解锁时不出现锁定项
- **WHEN** 会话处于 `welcome` 或 `locked`
- **THEN** 托盘菜单不含「锁定密码库」

#### Scenario: 解锁后锁定项出现
- **WHEN** 用户解锁密码库
- **THEN** 无需重启应用，托盘菜单即出现「锁定密码库」

#### Scenario: 托盘锁定
- **WHEN** 用户在解锁态点击「锁定密码库」
- **THEN** 会话立即锁定，渲染进程被清空，托盘菜单随之去掉该项

### FR-TR-003 恢复窗口

左键单击托盘图标 SHALL 显示并聚焦主窗口。窗口已在前台时单击 SHALL 不改变可见状态。

#### Scenario: 从隐藏恢复
- **WHEN** 窗口已隐藏，用户左键单击托盘图标
- **THEN** 窗口显示并获得焦点

#### Scenario: 已最小化时恢复
- **WHEN** 窗口处于最小化状态，用户左键单击托盘图标
- **THEN** 窗口先还原再聚焦

### FR-TR-004 关闭窗口行为

系统 SHALL 依据 `closeToTray` 决定关闭按钮的行为。

| `closeToTray` | 点击 × 的行为 |
| --- | --- |
| `true`（默认） | 拦截关闭，隐藏窗口；进程、会话、自动锁定定时器、自动备份调度器继续运行 |
| `false` | 正常关闭窗口；窗口全部关闭后按既有逻辑退出 |

#### Scenario: 默认隐藏到托盘
- **WHEN** `closeToTray` 为 `true`，用户点击 ×
- **THEN** 窗口消失但进程仍在，托盘图标仍在，密码库保持解锁

#### Scenario: 关闭改为退出
- **WHEN** 用户在设置中关闭该开关，点击 ×
- **THEN** 窗口关闭，程序退出，且经过完整清理链

#### Scenario: 隐藏不触发锁定
- **WHEN** 窗口因关闭而隐藏
- **THEN** 会话状态不变，不产生任何锁定事件

### FR-TR-005 退出的统一清理

无论退出由托盘「退出」、`closeToTray = false` 的 ×、还是其他路径触发，SHALL 经过同一套清理：剪贴板清零 → 备份调度器 dispose → 桥接服务 stop → 会话 dispose → logger flush。

#### Scenario: 托盘退出清理
- **WHEN** 用户在解锁态点击托盘「退出」
- **THEN** 剪贴板中的密码被清除，会话密钥被清零，进程退出

#### Scenario: 清理期间不重复触发
- **WHEN** 清理链执行期间再次请求退出
- **THEN** 直接放行，不重复执行清理

### FR-TR-006 隐藏期间的锁定语义

窗口隐藏 SHALL NOT 暂停任何既有安全机制。

#### Scenario: 自动锁定到点
- **WHEN** 窗口隐藏且超过自动锁定时长
- **THEN** 会话按原有策略锁定，托盘菜单去掉「锁定密码库」

#### Scenario: 休眠与锁屏
- **WHEN** 系统休眠或锁屏时窗口处于隐藏状态
- **THEN** 与窗口可见时一致，立即锁定

### FR-TR-007 二次启动恢复窗口

当应用已在运行且窗口隐藏时，第二次启动实例 SHALL 先显示窗口再聚焦。

#### Scenario: 隐藏状态下二次启动
- **WHEN** 窗口隐藏，用户再次双击程序图标
- **THEN** 原窗口显示并聚焦，不创建第二个进程

### FR-TR-008 设置项

设置页「应用设置」SHALL 增加开关「关闭窗口时最小化到托盘」，绑定 `closeToTray`，默认开启。

#### Scenario: 默认值
- **WHEN** 旧版本升级上来，`settings.json` 中没有 `closeToTray`
- **THEN** 读取结果为 `true`，行为与需求描述一致

#### Scenario: 字段损坏
- **WHEN** `settings.json` 中 `closeToTray` 不是布尔值
- **THEN** 只回退该字段为 `true`，其余设置保持不变

---

## 7. 非功能需求

| 编号 | 要求 |
| --- | --- |
| NFR-TR-001 | 托盘菜单构建为纯函数，输入会话状态即可得出菜单项，可单元测试 |
| NFR-TR-002 | 托盘实现不引入新依赖，只用 Electron 内置 `Tray` / `Menu` |
| NFR-TR-003 | 托盘图标不新增资源文件，复用 `resources/icon.png` |
| NFR-TR-004 | 托盘相关日志只记录结构化白名单字段（事件名、会话状态），不记录路径与窗口内容 |

---

## 8. 范围外

- 开机启动（注册表 Run 键）—— 经 D3 确认单独处理。
- 托盘图标的不同状态配色或角标。
- 托盘内直接展示或操作凭据。
- 关闭窗口时弹出「是否记住选择」的提示。
- macOS 菜单栏额外处理（本阶段只面向 Windows）。

---

## 9. 验收标准

1. 启动后托盘图标常驻；关闭窗口后图标仍在。
2. 三态菜单与本文 §6 FR-TR-002 的表格完全一致。
3. 左键单击可从隐藏或最小化状态恢复窗口。
4. `closeToTray = true` 时点 × 不退出进程，密码库保持解锁；`false` 时点 × 正常退出并完成清理。
5. 托盘「退出」清除剪贴板并销毁会话密钥。
6. 隐藏期间自动锁定、休眠、锁屏均照常触发。
7. 二次启动在窗口隐藏时能将其唤回。
8. 托盘提示文字不含密码库名称、路径与凭据信息。
9. 旧 `settings.json` 与新字段缺失/损坏三种情况均能正确回退。
10. `npm run verify` 全绿；`npm run test:e2e` 通过。

---

## 10. 风险

| 编号 | 风险 | 影响 | 缓解 |
| --- | --- | --- | --- |
| R-TR-1 | 窗口隐藏后用户找不到入口 | 误以为程序已退出，反复启动 | 托盘提示写明当前状态；二次启动唤回窗口 |
| R-TR-2 | 隐藏窗口后泄漏密钥存活时间变长 | 键盘记录等本地攻击面延长 | 自动锁定语义不变；托盘提供一键锁定 |
| R-TR-3 | `window-all-closed` 不再触发 | 依赖它的退出逻辑失效 | 实现时逐处确认，退出改为显式调用 |
| R-TR-4 | 托盘图标在部分 DPI/主题下不可见 | 用户无法操作 | 复用现有图标资源，按 Electron 默认行为处理 |
