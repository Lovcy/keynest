# Proposal

## Why

深色模式在需求文档中列为第二阶段打磨项（`docs/REQUIREMENTS.md` §10.2），`docs/TECHNICAL_DESIGN.md` 的 D20 也把它推迟到深色设计资源补齐之后。当前实现只接受 `light` / `system` 两种取值，且渲染层把生效主题写死为浅色（`App.tsx` 中 `resolvedTheme = 'light'`，设置页也注明「跟随系统时仍使用浅色」）。结果有两个：

- 用户选择「跟随系统」时并不会跟随系统，设置项形同虚设；
- 系统处于深色时，窗口边框、系统菜单与原生对话框可能由 Electron 跟随系统变深，而应用界面保持浅色，形成明显割裂。

现在补齐深色主题，让已有的主题设置真正生效，并让界面与原生部分使用同一套解析结果。

## What Changes

- `ThemeMode` 扩展为 `'light' | 'dark' | 'system'`，默认值保持 `system`；`settings.json` 不提升 `SETTINGS_VERSION`，沿用既有逐字段容错。
- 渲染层实现真正的主题解析：`system` 实时跟随系统主题变化，`light` / `dark` 强制；`data-theme` 继续表示用户偏好，新增 `data-resolved-theme` 作为样式与 Ant Design 的唯一判据。
- 新增暖调品牌深色设计 token：`global.css` 的深色变量块 + `theme/tokens.ts` 的深色 Ant Design 配置，覆盖全部页面（欢迎/创建/打开库、密码库外壳、凭据详情、设置、弹窗、Toast、锁定页）。
- 主进程按主题设置应用 Electron `nativeTheme.themeSource`，并在创建窗口前应用，配合窗口背景色避免启动首帧白闪；`settings:update` 修改主题时同步更新。
- 设置页主题选项增加「深色」，删除「跟随系统仍为浅色」的说明文案。
- 把深色配色对比度纳入量化验收：正文、次要文字、品牌色、语义色在深色下 ≥ 4.5:1（WCAG AA），由单元测试固化。
- 同步 `docs/TECHNICAL_DESIGN.md` §10.9、D20、§20.3 与 `docs/roadmap/DEVELOPMENT_PROGRESS.md`。

## Capabilities

### New Capabilities

- `app-theme`: 主题模式的持久化与容错、生效主题的解析（含跟随系统的实时变化）、渲染层深色外观与对比度、原生界面（窗口背景、原生菜单与对话框）跟随深色。

### Modified Capabilities

无。主 specs 目前只有 `app-tray` 与 `vault-library`，都不涉及主题；`app-settings` 尚未同步进主 specs，主题字段的行为由新的 `app-theme` 能力承载。

## Impact

- 共享层：`src/shared/types/settings.ts`、`src/shared/schemas/settings.ts`（`THEME_MODES` 与主题 schema）、`src/shared/constants.ts`（默认值不变）。
- 主进程：新增原生主题应用模块（封装 `nativeTheme` 与窗口背景色决策）；`src/main/index.ts` 启动顺序；`src/main/ipc/settings-handlers.ts` 增加主题变更回调；`src/main/window.ts` 窗口背景色。
- 渲染进程：`src/renderer/src/App.tsx`、`src/renderer/src/theme/tokens.ts`、`src/renderer/src/styles/global.css`、`src/renderer/src/routes/SettingsPage.tsx`。
- IPC：**不新增通道**，主题仍通过既有 `settings:get` / `settings:update` 读写。
- 数据模型：`VaultPayload`、`.vault` 容器与 `VAULT_SCHEMA_VERSION` 不变；`settings.json` 的 `theme` 字段新增合法取值。
- 依赖：无新增依赖，颜色全部由既有 Ant Design 主题 token 与 CSS 变量承载。
- 测试：schema 与设置容错、主题解析（含 system 实时变化）、深色 token 与 CSS 变量一致性、对比度、设置页切换；E2E 覆盖启动主题与切换即时生效。
- 文档：`docs/TECHNICAL_DESIGN.md`、`docs/roadmap/DEVELOPMENT_PROGRESS.md`。

## Out of Scope

- 浏览器扩展 popup 的深色适配（扩展是独立构建产物，另行确认）。
- 用户自定义配色、主题编辑器或按页面/按站点主题。
- macOS 专用的窗口装饰处理。
- 修改任何密码库数据、加密流程或安全基线。
