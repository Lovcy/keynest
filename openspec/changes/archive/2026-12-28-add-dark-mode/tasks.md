# Tasks

## 1. 共享层：主题取值

- [x] 1.1 `src/shared/schemas/settings.ts` 的 `THEME_MODES` 增加 `dark`，确认 `themeModeSchema`、`appSettingsSchema`、`appSettingsFieldSchemas`、`settingsPatchSchema` 同步接受新值，`npm run test -- src/test/unit/shared` 相关 schema 测试通过
- [x] 1.2 补充 schema 单测：`dark` 通过校验；未知值、数字、`null` 被拒绝；`settingsPatchSchema` 接受 `{ theme: 'dark' }`，测试文件内断言通过后继续
- [x] 1.3 `src/main/services/settings.ts` 确认 `SETTINGS_FIELDS` 已含 `theme`、`SETTINGS_VERSION` 不提升；补容错测试：非法主题只回退该字段为 `system`，其他字段保持原值

## 2. 渲染层：深色 token 与解析

- [x] 2.1 `src/renderer/src/theme/tokens.ts` 增加 `uiTokensDark` 与 `workbenchThemeDark`（`algorithm: [antdTheme.darkAlgorithm]` + 深色 token + 组件 token），导出 `resolveUiTokens` / `resolveWorkbenchTheme`，确认 `npm run typecheck` 通过
- [x] 2.2 `src/renderer/src/styles/global.css` 增加 `:root[data-resolved-theme='dark']` 变量块（含侧栏、阴影、`textInverse` 翻转、`color-scheme: dark`），确认浅色 `:root` 块未改动
- [x] 2.3 新增 `src/renderer/src/theme/contrast.ts`，导出相对亮度与对比度计算函数，避免在测试里复制公式
- [x] 2.4 扩展 `src/test/unit/renderer/ui-tokens.test.ts`：深色块变量与 `uiTokensDark` 镜像；语义色与品牌色引用正确；测试通过
- [x] 2.5 新增 `src/test/unit/renderer/dark-contrast.test.ts`：正文、次要文字、占位文字、品牌色、成功/警告/错误/信息色与各自底色对比度均 ≥ 4.5:1，测试通过

## 3. 渲染层：生效主题与设置页

- [x] 3.1 新增 `src/renderer/src/theme/resolve-theme.ts`：`resolveTheme(preference, systemPrefersDark)` 纯函数；补单测覆盖 3×2 组合，测试通过
- [x] 3.2 `src/renderer/src/App.tsx` 改为按偏好 + `matchMedia` 解析生效主题，写入 `data-theme` 与 `data-resolved-theme`，并以 `resolveWorkbenchTheme` 传给 `ConfigProvider`；`system` 时订阅 `change` 即时更新
- [x] 3.3 更新 `src/test/unit/renderer/app-theme.test.tsx`：断言 `dark` 偏好下 `resolvedTheme` 为 `dark`；`system` 下随 mock 的 `matchMedia` 变化即时重解析；组件测试通过
- [x] 3.4 `src/renderer/src/routes/SettingsPage.tsx` 主题选项增加「深色」，删除「跟随系统仍为浅色」文案；补组件测试：三个选项渲染、切换调用 `settings:update` 且 payload 为 `{ theme: 'dark' }`

## 4. 主进程：原生主题

- [x] 4.1 新增 `src/main/theme.ts`：`resolveNativeThemeSource`、`applyNativeTheme`、`resolveWindowBackgroundColor`，`nativeTheme` 以接口注入；补单测覆盖三种偏好与系统深浅两种解析结果
- [x] 4.2 `src/main/ipc/settings-handlers.ts` 增加可选 `onThemeApplied` 回调，仅在 `theme` 变化且写入成功后触发；补单测：主题变化触发一次、其他字段变化不触发
- [x] 4.3 `src/main/index.ts` 在 `settingsService.load()` 之后、`ensureMainWindow()` 之前应用原生主题；`registerIpcHandlers` 传入主题回调；补一个启动顺序相关的集成测试（注入假 `nativeTheme`，断言在窗口创建前调用）
- [x] 4.4 `src/main/window.ts` 接收 `backgroundColor` 并在窗口创建时设置；新增 `window.setBackgroundColor` 的调用点在主题切换回调中；补单测断言解析出的背景色与生效主题一致

## 5. E2E 与真实界面验证

- [x] 5.1 E2E：预置 `settings.json` 的 `theme: 'dark'` 启动后根节点 `data-resolved-theme="dark"`、页面背景为深色；切换回浅色后根节点与背景立即变浅
- [x] 5.2 E2E：设置页选择深色后重启应用仍为深色（持久化）
- [x] 5.3 `npm run dev` 实际核对欢迎页、解锁页、密码库首页、凭据详情、设置、导入导出弹窗与锁定页的深色外观；无法运行时在汇报中明确说明

## 6. 文档同步

- [x] 6.1 `docs/TECHNICAL_DESIGN.md` §10.9 改为支持浅色/深色/跟随系统，补充深色 token 与原生主题策略；D20 更新决策；§20.3 的 `theme` 类型注释更新
- [x] 6.2 `docs/roadmap/DEVELOPMENT_PROGRESS.md` 记录深色模式完成状态

## 7. 集成收口

- [x] 7.1 `npm run verify` 全绿（typecheck + lint + format + test + openspec validate）
- [x] 7.2 `npm run test:e2e` 全绿，并在汇报中列出新增用例
- [ ] 7.3 人工验收：系统深浅切换（跟随系统）、显式深浅切换、重启保持、切换不锁定会话、无首帧白闪
