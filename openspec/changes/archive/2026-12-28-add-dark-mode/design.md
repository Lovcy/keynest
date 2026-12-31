# Design

## Context

现状（实现层面）：

- `src/renderer/src/theme/tokens.ts` 是渲染层唯一颜色来源，`uiTokens`（暖米白 + 香槟金）与 `global.css` 的 `:root` 变量一一对应，并由 `src/test/unit/renderer/ui-tokens.test.ts` 做镜像断言。
- `workbenchTheme` 只包含浅色语义 token，`src/renderer/src/App.tsx` 把它传给唯一的 `ConfigProvider`；`App.tsx` 同时把 `document.documentElement.dataset.theme` 设为用户偏好、把 `dataset.resolvedTheme` 写死为 `light`。
- `src/shared/schemas/settings.ts` 的 `THEME_MODES = ['light', 'system']`；`src/main/services/settings.ts` 按字段容错读取 `settings.json`，`SETTINGS_VERSION = 2`。
- `src/main/index.ts` 在 `app.whenReady()` 中先 `await settingsService.load()`，再 `ensureMainWindow()`；`src/main/window.ts` 创建窗口时未设置 `backgroundColor`；全仓库没有使用 `nativeTheme`。
- 设置页的 `settings:update` 经 `src/main/ipc/settings-handlers.ts` 写入，handler 注册在 `src/main/ipc/index.ts`，当前不接收副作用回调。
- 既有测试 `src/test/unit/renderer/app-theme.test.tsx` 断言 `resolvedTheme === 'light'`；`ui-tokens.test.ts` 用正则从 `global.css` 读取变量并与 `uiTokens` 比较。

约束：不新增依赖；不新增 IPC 通道；不改变 `.vault` 格式与安全基线；渲染进程不接触文件或密钥；扩展是独立产物，不在本次范围。

## Goals / Non-Goals

**Goals:**

- 主题选择（浅/深/跟随系统）在界面与原生窗口界面（窗口背景、原生菜单、系统对话框）上得到同一个生效结果。
- 深色配色沿用 Warm Minimalism 的暖调识别，并满足 WCAG AA 对比度。
- 启动与切换都不出现白色闪帧；主题切换不触碰密码库数据与会话状态。
- 深色/浅色 token 继续以单一来源维护，避免 CSS 变量与 Ant Design token 漂移。

**Non-Goals:**

- 浏览器扩展 popup 的深色适配。
- 用户自定义配色、主题编辑器、按页面主题。
- 高对比度主题或 `forcedColors` 专项适配（仅保证默认深色可用）。

## Decisions

### D1. 主进程拥有原生主题，渲染层确定性解析生效主题

- 主进程新增 `src/main/theme.ts`：
  - `resolveNativeThemeSource(preference)` → `'light' | 'dark' | 'system'`；
  - `applyNativeTheme(nativeTheme, preference)`，在 `settingsService.load()` 之后、`ensureMainWindow()` 之前调用一次；
  - `createSettingsHandlers` 增加可选 `onThemeApplied` 回调，`settings:update` 成功且 `theme` 变化后再次调用。
- 渲染层 `resolveTheme(preference, systemPrefersDark)` 为纯函数：`light`/`dark` 直接返回自身；`system` 返回 `systemPrefersDark`。`systemPrefersDark` 来自 `window.matchMedia('(prefers-color-scheme: dark)')` 并订阅 `change`。

**为什么**：`nativeTheme.themeSource` 是 Electron 控制原生菜单、系统对话框与窗口装饰的官方开关，且会同步到渲染进程的 `prefers-color-scheme`；渲染层再用偏好显式解析，可以在原生主题尚未生效或设置被外部改写时仍与用户选择保持一致。

**备选**：由主进程广播 `theme:changed` 事件。拒绝——需要新增 IPC 事件并同步 5 处定义，同时制造第二个主题真相来源；`nativeTheme` + `matchMedia` 已经提供实时信号。

### D2. 启动顺序解决首帧闪白

1. `settingsService.load()` 后立即 `applyNativeTheme`；
2. 由 `resolveResolvedTheme(preference, nativeTheme.shouldUseDarkColors)` 得到启动生效主题，传入 `createMainWindow({ backgroundColor })`；
3. `nativeTheme.themeSource` 在窗口加载前已生效，因此 `App.tsx` 初始默认值 `system` 经 `matchMedia` 解析出的结果与已保存偏好一致，`ConfigProvider` 首帧即为正确主题；
4. 运行时切换主题调用 `window.setBackgroundColor()` 同步窗口背景。

**备选**：在 `index.html` 内联脚本读取设置——需要 IPC 同步读取，引入新通道与启动阻塞；不采用。

### D3. 双层 token 由同一深色调色板驱动

- `theme/tokens.ts` 新增 `uiTokensDark`（与 `uiTokens` 同构）与 `workbenchThemeDark`；`workbenchThemeDark = { algorithm: [antdTheme.darkAlgorithm], token: {...深色 token}, components: {...深色组件 token} }`；导出 `resolveWorkbenchTheme(resolved)` 与 `resolveUiTokens(resolved)`。
- `global.css` 新增 `:root[data-resolved-theme='dark'] { color-scheme: dark; ...覆盖全部变量... }`。
- 测试扩展 `ui-tokens.test.ts`：从深色块解析变量并与 `uiTokensDark` 比较，保证两个来源不漂移。

**深色调色板（初稿，最终值由实现时对比度测试固化）**

| Token | 值 | 用途 |
| --- | --- | --- |
| page / surface / surfaceMuted | `#181511` / `#201C17` / `#1C1914` | 页面与卡片面 |
| line / lineSoft | `#3A342B` / `#2C2821` | 描边 |
| brand / brandHover / brandActive / brandPressed | `#C9A46A` / `#D8B67E` / `#E4C592` / `#F2DDB6` | 品牌阶梯（深色下提亮） |
| brandSoft / brandTint / brandBorder | `#3A3024` / `#2A241C` / `#4A3E2C` | 选中、标签底、品牌描边 |
| textPrimary / textSecondary / textTertiary / textPlaceholder | `#F2EDE4` / `#C6BFB3` / `#9C9488` / `#8E877B` | 文字 |
| textInverse | `#1F1A13` | **语义翻转**：深色下品牌底上的反色文字改为深墨 |
| success / bg / border | `#7FB894` / `#1E2E24` / `#2F4736` | 成功 |
| warning / bg / border | `#D9A45B` / `#33271A` / `#4C3A23` | 警告 |
| danger / bg / border | `#E29A8E` / `#33211E` / `#54322C` | 错误 |
| info / bg / border | `#C6BFB3` / `#26221C` / `#3A342B` | 信息 |
| rail-* | bg `#14110D`、hover `#221E18`、active `#2A241B`、text `#EDE7DD`、muted `#B3AB9E`、icon `#D2AE74`、border `#2E2921`、danger `#E29A8E`、dangerBg `#33211E` | 侧栏 |
| shadow-card / overlay / auth | `rgb(0 0 0 / 40%)` / `50%` / `45%` | 阴影改为黑投影 |

对比度实测（相对亮度公式）：正文 15.6:1、次要文字 9.97:1、文字占位 5.11:1、品牌色 7.8:1、成功/警告/错误/信息 6.2–8.2:1，均 ≥ 4.5:1。

`colorTextLightSolid` 在深色主题下设为 `#1F1A13`，使金色主按钮文字为深墨，避免白字压金底。

### D4. 文档属性契约

- `document.documentElement.dataset.theme`：用户偏好（`light` / `dark` / `system`），设置页与测试使用；
- `document.documentElement.dataset.resolvedTheme`：`light` / `dark`，所有 CSS 与 `ConfigProvider` 只依据它；
- `:root` 与深色块分别设置 `color-scheme`，让滚动条、原生表单控件跟随。

### D5. 不改数据、不改 IPC、不扩安全面

- `settings.json` 的 `theme` 仅新增合法值 `dark`；`SETTINGS_VERSION` 保持 2；字段级容错沿用。
- 不新增 IPC 通道；主题仍走 `settings:get` / `settings:update`。
- 渲染进程只接收设置对象，不读取文件；主题不影响会话、锁定、剪贴板与密码显示规则。

### D6. 验证策略

- 单测（shared）：`themeModeSchema` 接受 `dark`、拒绝未知值；设置逐字段容错。
- 单测（main）：`applyNativeTheme` 用注入的 `nativeTheme` 假实现断言 `themeSource`；窗口背景解析。
- 单测（renderer）：`resolveTheme` 三种偏好 × 两种系统主题；`matchMedia` change 触发重解析；深色 token 与 CSS 深色块镜像；对比度计算（正文/次要/语义色均 ≥ 4.5）。
- 组件测试：设置页出现三个主题选项，切换 `dark` 调用 `settings:update`；`App` 在 `dark` 偏好下写入 `data-resolved-theme="dark"`。
- E2E：以 `theme: 'dark'` 启动后根节点为深色且页面背景为深色；设置页切换后立即生效；重启后保持。

## Risks / Trade-offs

- [Ant Design `darkAlgorithm` 与自定义语义 token 叠加后，个别组件（Tag、Alert、Select、Menu、Tabs）仍取到浅色推导值] → 在 `components` 中显式覆盖品牌/语义相关 token；沿用现有 `status-tag-theme.test.tsx` 思路补深色断言；人工跑 `npm run dev` 逐页核对。
- [`nativeTheme.themeSource` 与渲染进程 `matchMedia` 的同步存在平台差异] → 渲染层不依赖 `matchMedia` 解析显式偏好；E2E 断言显式深浅色；系统跟随用可注入的 media query 单测覆盖。
- [深色阴影/半透明叠层在深色底上对比不足] → 阴影统一改为黑色投影；叠加层（弹窗遮罩）使用 `rgb(0 0 0 / 55%)` 并在设置页核对。
- [首帧顺序错误导致白闪] → 启动时先应用 `nativeTheme` 再创建窗口，并设置窗口背景色；E2E 启动用例断言首帧背景。
- [`textInverse` 语义翻转后，若某处把 `textInverse` 当“白色”用] → 全仓库搜索 `textInverse` 使用点，限制为品牌底上的文字；新增深色 token 测试覆盖。

## Migration Plan

- 无数据迁移：旧 `settings.json` 的 `light` / `system` 原样有效；`dark` 只被新 schema 接受。
- 回滚：把 `theme` 改回 `light` / `system` 即可恢复原外观；深色代码可整体回退，不影响密码库文件。
- 若用户设置文件中 `theme` 为历史非法值，按既有逐字段容错回退为 `system`。

## Open Questions

无。深色覆盖范围（桌面端全部界面 + 原生）、配色方向、实时跟随与对比度标准均已在需求确认阶段确定。
