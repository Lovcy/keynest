# 系统托盘 · 技术设计

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **文档状态**：待实现
- **上游依据**：`docs/features/system-tray/REQUIREMENTS.md`、`AGENTS.md` §2 分层约束

---

## 1. 设计目标

在不修改加密核心、容器格式与会话状态机的前提下，给主进程增加一个托盘服务，并调整窗口关闭语义。托盘本身不接触任何凭据数据，只读取会话状态字符串。

---

## 2. 现状约束（决定了设计取舍）

| 约束 | 来源 | 对设计的影响 |
| --- | --- | --- |
| 会话只有三个事件，无通用状态变更事件 | `session.ts:37` | 不为托盘新增会话事件，改为「IPC 后置刷新 + 订阅 `locked`」 |
| `quitting` 是 `index.ts` 模块级变量 | `index.ts:38` | 关闭拦截必须注册在 `index.ts`，否则读不到该标志 |
| `createMainWindow()` 返回值未被保存 | `index.ts:159` | 需要引入窗口单例，否则 `activate` 会创建第二个窗口 |
| `second-instance` 只处理 `isMinimized()` | `index.ts:65` | 必须改为统一的 `showMainWindow()`，否则隐藏窗口唤不回 |
| 打包时应用菜单为 `null` | `security.ts:71` | 托盘是唯一全局入口，菜单项必须一次到位 |
| 设置按字段容错恢复 | `settings.ts:355` | 新字段走同一套 `appSettingsFieldSchemas`，不写特殊分支 |

---

## 3. 模块划分

### 3.1 新增 `src/main/tray.ts`

纯主进程模块，导出三样东西：

```ts
/** 托盘菜单项标识；顺序即显示顺序。 */
export type TrayMenuItemId = 'open' | 'lock' | 'quit'

export const TRAY_MENU_LABELS: Record<TrayMenuItemId, string> = {
  open: '打开主窗口',
  lock: '锁定密码库',
  quit: '退出'
}

/** 会话状态归一：boot / welcome 都视为「未打开密码库」。 */
export function buildTrayMenu(status: SessionStatus): TrayMenuItemId[] {
  const items: TrayMenuItemId[] = ['open']
  if (status === 'unlocked') items.push('lock')
  items.push('quit')
  return items
}

export function resolveTrayTooltip(status: SessionStatus): string {
  const state =
    status === 'unlocked' ? '已解锁' : status === 'locked' ? '已锁定' : '未打开密码库'
  return `钥匣 KeyNest · ${state}`
}
```

`buildTrayMenu` 与 `resolveTrayTooltip` 是纯函数，是单元测试的主要对象。它们**不接收 vaultName**，从签名上杜绝把库名写进提示文字。

`TrayService` 用接口注入 Electron 的 `Tray` / `Menu`，便于在 Node 环境下构造假实现：

```ts
export interface TrayLike {
  setToolTip(text: string): void
  setContextMenu(menu: MenuLike): void
  on(event: 'click', listener: () => void): void
  destroy(): void
}

export interface MenuLike {
  // 仅需要 buildFromTemplate 的产物，测试里是空对象
}

export interface TrayMenuAdapter {
  buildFromTemplate(items: TrayMenuTemplateItem[]): MenuLike
}

export interface TrayMenuTemplateItem {
  label: string
  click: () => void
}

export class TrayService {
  start(): void      // 创建 Tray、挂 click、刷新一次；失败抛出，由调用方降级
  refresh(): void    // 按当前会话状态重建菜单与提示文字
  dispose(): void    // 销毁 Tray，释放系统资源
}
```

`refresh()` 每次都重建菜单，不比较差异。菜单只有三项，重建成本可忽略；这样做避免引入「状态没变就不刷新」的缓存逻辑，减少出错面。

### 3.2 `src/main/index.ts`

新增四个职责：

**(1) 窗口单例**

```ts
let mainWindow: BrowserWindow | null = null

function ensureMainWindow(): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow
  mainWindow = createMainWindow()
  mainWindow.on('closed', () => {
    mainWindow = null
  })
  return mainWindow
}

/** 显示并聚焦主窗口；隐藏、最小化两种情况都能恢复。 */
function showMainWindow(): void {
  const window = ensureMainWindow()
  if (window.isMinimized()) window.restore()
  if (!window.isVisible()) window.show()
  window.focus()
}
```

`second-instance` 与 `activate` 都改为调用 `showMainWindow()`。这同时修掉了 R-TR-1（用户找不到入口）。

**(2) 关闭拦截**

```ts
function attachCloseToTray(window: BrowserWindow): void {
  window.on('close', (event) => {
    if (quitting) return
    if (!settingsService?.get().closeToTray) return
    event.preventDefault()
    window.hide()
  })
}
```

四个判断缺一不可：

- `quitting` 为真说明正在退出，必须放行销毁，否则清理链走完后窗口关不掉；
- `closeToTray` 为假时立刻返回，保持原有关闭语义；
- `settingsService` 为空说明设置尚未加载，保守地让窗口正常关闭；
- `event.preventDefault()` 必须在 `hide()` 之前。

**(3) 托盘装配**

```ts
tray = new TrayService({
  iconPath: resolveWindowIconPath(__dirname),
  Tray: Tray as unknown as TrayConstructor,
  Menu: { buildFromTemplate: (items) => Menu.buildFromTemplate(items) },
  getSessionStatus: () => session?.getSession().status ?? 'boot',
  onOpenWindow: showMainWindow,
  onLock: () => void session?.lock('tray'),
  onQuit: () => app.quit()
})
try {
  tray.start()
} catch {
  // 托盘不可用不影响桌面密码管理核心功能。
  tray = null
}
```

降级策略与 `BridgeServer` 一致：托盘失败只记录日志，不阻断启动。

**(4) 状态刷新**

`registerIpcHandlers` 增加可选依赖 `onSessionChange?: () => void`，在会改变会话状态的通道返回后调用。覆盖 `vault:create`、`vault:open`、`vault:unlock`、`vault:lock`、`vault:close`。另外订阅 `SESSION_EVENTS.locked`，覆盖休眠、锁屏与自动锁定这些不经 IPC 的路径。

```ts
session.events.on(SESSION_EVENTS.locked, () => tray?.refresh())
```

`lock-pending` 不刷新菜单——此时库仍可解锁，菜单不应变化。

### 3.3 设置

`src/shared/types/settings.ts` 增加：

```ts
/** 关闭窗口时隐藏到托盘而非退出；只存行为偏好，不含敏感数据。 */
closeToTray: boolean
```

`DEFAULT_APP_SETTINGS` 中取 `true`。`src/shared/schemas/settings.ts` 同步更新 `appSettingsSchema` 与 `appSettingsFieldSchemas`，并把 `closeToTray` 加入 `settingsPatchSchema`（渲染进程可编辑）。

`src/main/services/settings.ts` 的 `SETTINGS_FIELDS` 数组加入 `'closeToTray'`。因为 `recoverSettings` 是逐字段 zod 校验、缺字段直接用默认值，**不需要新增迁移**，也不需要提升 `SETTINGS_VERSION`。

### 3.4 渲染进程

`SettingsPage.tsx` 的「应用设置」分组新增一个开关，与现有 `openLastVaultOnStart`、`autoBackupEnabled` 的写法一致：

```tsx
<Switch
  checked={settings.closeToTray}
  onChange={(checked) => void apply({ closeToTray: checked })}
/>
```

不需要新增 IPC 通道：`settings:get` / `settings:update` 已经覆盖。

---

## 4. 数据流

```
窗口点击 ×
  └─> close 事件
        ├─ quitting === true        ──> 放行销毁
        ├─ closeToTray === false    ──> 放行销毁 ──> window-all-closed ──> app.quit()
        └─ closeToTray === true     ──> preventDefault + hide()
                                          └─ 进程、会话、定时器全部存活

托盘左键单击
  └─> showMainWindow() ──> restore? → show() → focus()

托盘右键「锁定密码库」
  └─> session.lock('tray') ──> SESSION_EVENTS.locked ──> tray.refresh()

解锁 / 打开 / 关闭 / 创建密码库
  └─> IPC handler 返回 ──> onSessionChange() ──> tray.refresh()

托盘「退出」
  └─> app.quit() ──> before-quit（quitting = true）
        └─ 剪贴板清零 → 备份调度器 dispose → 桥接 stop → 会话 dispose → logger flush → app.quit()
```

---

## 5. 关键实现点与取舍

| 议题 | 结论 | 理由 |
| --- | --- | --- |
| 是否为托盘新增会话事件 | 否 | 会改动核心安全模块；用 IPC 后置 + `locked` 订阅已覆盖全部状态变化 |
| 菜单是否置灰不可用项 | 否，直接不渲染 | 需求明确要求「未解锁时该项不出现」 |
| 是否缓存菜单避免重复重建 | 否 | 三项菜单重建开销可忽略，去掉缓存就没有「状态变了没刷新」的问题 |
| 图标格式 | 复用 `resources/icon.png` | 不新增资源；Electron 在 Windows 上接受 PNG 托盘图标 |
| `window-all-closed` 是否改写 | 保留原样 | `closeToTray = true` 时窗口是隐藏，该事件不会触发；为 `false` 时行为与现在一致 |
| 托盘创建失败 | 降级为不启用，不阻断启动 | 与 `BridgeServer` 的既有取舍一致 |

---

## 6. 测试策略

| 层级 | 对象 | 断言要点 |
| --- | --- | --- |
| 单元 | `buildTrayMenu` | 三种状态各自的结果；`boot` 与 `welcome` 等价；未解锁时绝不含 `lock` |
| 单元 | `resolveTrayTooltip` | 三态文案；**结果中不出现任何库名**（构造带库名的快照也不影响，因为签名不接收它） |
| 单元 | `TrayService` | `refresh()` 每次重建菜单；`dispose()` 调用 `destroy()`；`click` 事件触发 `onOpenWindow` |
| 单元 | 设置容错 | 缺 `closeToTray` → `true`；非布尔 → 回退 `true` 且其余字段不变 |
| 单元 | 设置 patch | `closeToTray` 可被 `settings:update` 接受 |
| 集成 | IPC 契约 | 不新增通道，已有契约测试保持通过 |
| E2E | 窗口显隐 | `closeToTray = true` 时点 × 后进程存活、`showMainWindow` 能唤回；`false` 时进程退出 |

E2E 无法直接断言系统托盘图标（Playwright 无法访问系统托盘），因此托盘菜单的可见性由单元测试覆盖，E2E 只验证窗口生命周期与设置项生效。

---

## 7. 回退方案

托盘整体是可选组件：`TrayService.start()` 抛错时 `tray` 置为 `null`，应用退化为现状（关闭即退出），其余功能不受影响。`closeToTray` 留空或损坏同样回退到「最小化到托盘」，不改变窗口是否存在。

---

## 8. 不做的事

- 不写注册表，不实现开机启动（需求 D3）。
- 不新增依赖，不使用第三方托盘库。
- 不修改 `SessionService`、`crypto.ts`、`vault-file.ts`。
- 不新增 IPC 通道。
- 不改变自动锁定与剪贴板清理的任何阈值或时序。
