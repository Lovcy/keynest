# UI 设计系统升级 · 实施报告

日期：2026-12-22

## 1. 实施范围

按 `docs/UI_DESIGN_AUDIT.md` 与 `docs/UI_DESIGN_SYSTEM.md` 的推荐方案实施 Warm Minimalism 设计系统，覆盖：

- 统一设计 Token、AntD 主题、全局样式与语义色。
- 认证页（欢迎、创建、打开、锁定）品牌区。
- 工作台外壳、侧栏、关闭密码库确认。
- 首页头部、备份提醒、搜索筛选、网格/列表视图、凭据卡片、空态。
- 凭据详情页字段布局与操作层级。
- 凭据编辑抽屉分区、字段级校验、未保存修改提醒、固定底栏。
- 分类/标签管理弹窗的工具栏、行布局与凭据数量。
- 导入/导出格式说明、步骤与阶段反馈、成功摘要。
- 设置页保存状态反馈。
- 响应式断点与窗口最小宽度调整。

未改变：密码库数据结构、加密/解密流程、IPC 契约与参数、业务校验规则、现有字段与文案含义。未引入新 UI 框架或网络资源。

## 2. 主要实现

### 2.1 Token 与主题

- 新增 `src/renderer/src/theme/tokens.ts`
  - `uiTokens`：页面/卡片/分隔线、品牌色、文本色（含占位符）、语义色、字体、圆角、阴影。
  - `workbenchTheme`：AntD `ThemeConfig`，统一主色、链接、语义色、背景、边框、圆角、控件高度、输入聚焦阴影、Tabs、Select、Tag、Modal。
- `src/renderer/src/App.tsx` 改用 `workbenchTheme`，移除内联主题配置。
- `src/renderer/src/styles/global.css`
  - `:root` 变量与 `uiTokens` 镜像；移除主按钮、命中标签、随机阴影的硬编码颜色。
  - 统一首页与设置页内容宽度（最大 1200px）、卡片/列表/详情/抽屉/认证页样式。
  - 为 AntD Alert 增加暖色语义背景/边框覆盖。
  - 列表视图操作区在行尾；窄屏单列与紧凑侧栏规则。
- 占位符颜色设为 `#7A756C`（白底对比度 4.58），提升到 WCAG AA。

### 2.2 品牌与脚手架

- 新增 `src/renderer/src/components/layout/BrandMark.tsx`，使用随包 `assets/icon.png`，无远程资源。
- 欢迎、创建、打开、锁定页统一加入 `BrandMark`，保留原有标题、说明与行为。
- `VaultShell` 的“关闭密码库”增加二次确认，说明会清除会话解锁状态但不删除文件；支持取消。
- 新增窗口图标路径解析 `resolveWindowIconPath`，窗口 `minWidth` 由 1080 调整为 960。
- `tsconfig.test.json` 增加 `vite/client` 类型，支持 PNG 导入；ESLint 忽略 `_etest/**`。

### 2.3 首页与凭据卡片

- `ui-store` 新增 `viewMode: 'grid' | 'list'`、`setViewMode`、`clearFilters`。
  - 锁定/重置时恢复网格视图；手动“清除全部条件”仅清筛选，保留当前视图。
- 首页新增网格/列表切换（带 Tooltip、`aria-label="视图切换"`），两种视图共享筛选结果与虚拟滚动。
- `CredentialCard` 新增 `layout` 变体，保留 `.credential-card-head/content/footer/actions` 结构与全部操作。
- 卡片头像改为品牌浅底 + 深色首字，移除随机 HSL。
- 首页状态改为“已解锁”胶囊 + 本地加密说明，替换默认绿色 Tag。

### 2.4 详情、抽屉与管理弹窗

- 详情页：主操作唯一；信息区改为统一字段行，网址/备注/类型字段分组；密码/PIN 使用等宽字体并保留默认明文与复制/隐藏行为。
- 编辑抽屉：
  - 表单分为基础信息、组织与识别、类型字段、账号项、备注。
  - 名称、网址、标签数量使用 `Form.Item` 字段级错误，顶部全局错误仍保留。
  - 基于初始快照判断是否有未保存修改；关闭时弹窗确认“放弃修改/继续编辑”，无修改直接关闭。
  - 类型切换保留既有字段值逻辑；底部操作栏固定。
- 分类/标签管理：工具栏自适应宽度；分类/标签行展示名称、类型与“N 条凭据”数量；重命名、删除确认与空态保留。

### 2.5 导入导出与设置

- 导入面板：格式说明、四步步骤条（选择文件/解密预览/确认导入/完成）、解密/备份/保存阶段文案；冲突卡片样式统一。
- 导出面板：格式说明、成功摘要包含保存路径（仅路径，不含凭据内容）。
- 设置页：密码库设置显示“修改待保存/已保存/当前没有待保存的修改”，应用设置保存后显示“设置已保存”。

### 2.6 无障碍与交互状态

- 图标按钮使用 `IconButton`（Tooltip + `aria-label`），危险操作使用确认弹窗。
- 统一 hover/active/focus/disabled 样式；输入聚焦使用品牌色描边与柔和阴影。
- 关键对比度：主按钮白字 `#95652D`、次要文本 `#6B665E`、成功 `#3F7A5A` 配 `#EDF5F0`、警告 `#96631A`、危险 `#A5372C` 均达到 AA；占位符提升至 4.58。
- 列表、搜索、最近使用、收藏、导入预览不展示密码/PIN/卡号全文或备注全文；卡号仍仅末四位。

## 3. 变更文件

新增：

- `src/renderer/src/theme/tokens.ts`
- `src/renderer/src/components/layout/BrandMark.tsx`
- `src/renderer/src/assets/icon.png`、`resources/icon.png`
- `src/test/unit/renderer/ui-tokens.test.ts`
- `src/test/unit/framework/window-icon.test.ts`
- `openspec/changes/add-ui-design-system/`（proposal/spec/design/tasks）
- `docs/UI_DESIGN_AUDIT.md`、`docs/UI_DESIGN_SYSTEM.md`
- `docs/ui-review/warm-*.png`（视觉检查截图，假数据）

修改（主要）：

- `src/renderer/src/App.tsx`
- `src/renderer/src/styles/global.css`
- `src/renderer/src/stores/ui-store.ts`
- `src/renderer/src/routes/HomePage.tsx`
- `src/renderer/src/routes/CredentialDetailPage.tsx`
- `src/renderer/src/components/credentials/CredentialCard.tsx`
- `src/renderer/src/components/credentials/CredentialAvatar.tsx`
- `src/renderer/src/components/credentials/CredentialFormDrawer.tsx`
- `src/renderer/src/components/credentials/CategoryTagManagerModal.tsx`
- `src/renderer/src/components/layout/VaultShell.tsx`
- `src/renderer/src/components/transfer/ImportPanel.tsx`
- `src/renderer/src/components/transfer/ExportPanel.tsx`
- `src/renderer/src/routes/SettingsPage.tsx`
- `src/renderer/src/routes/WelcomePage.tsx`、`CreateVaultPage.tsx`、`OpenVaultPage.tsx`、`LockedScreen.tsx`
- `src/main/window.ts`、`src/main/window-options.ts`
- `eslint.config.mjs`、`tsconfig.test.json`

测试更新：

- `src/test/unit/renderer/ui-tokens.test.ts`（新增）
- `src/test/unit/renderer/ui-store.test.ts`
- `src/test/unit/renderer/home-credentials.test.tsx`
- `src/test/unit/renderer/credential-form.test.tsx`
- `src/test/unit/renderer/vault-shell.test.tsx`
- `src/test/unit/renderer/settings-page.test.tsx`
- `src/test/unit/renderer/app-theme.test.tsx`
- `src/test/unit/renderer/credential-detail.test.tsx`
- `src/test/unit/renderer/credential-actions.test.tsx`
- `src/test/unit/framework/window-icon.test.ts`（新增）
- `src/test/e2e/helpers.ts`、`src/test/e2e/credentials.spec.ts`

## 4. 验证命令与真实结果

| 命令 | 结果 |
| --- | --- |
| `npm run typecheck` | 通过 |
| `npx vitest run src/test/unit/renderer` | 25 个文件、169 个测试全部通过 |
| `npm run test:e2e` | 构建通过；6 个 E2E 全部通过（含锁定清理、导入导出、重启打开） |
| `npm run verify` | 全部通过：TypeScript、ESLint、Prettier、72 个测试文件 / 472 个单元测试、OpenSpec 15 项严格校验 |
| 临时视觉检查（Electron + Playwright） | 1 个检查通过，生成 8 张截图；检查规范已在完成后删除 |

视觉检查覆盖 1280×800 与 960×720：首页网格/列表、详情、编辑抽屉、分类标签、导入导出、锁定页、窄屏单列。检查中发现并修复：

1. AntD Alert 冷色背景 → 暖色语义覆盖。
2. 抽屉原生文件输入可见 → 隐藏。
3. 960 宽侧栏“添加凭据”溢出 → 图标按钮 44px。
4. 列表卡片标题截断 → 行布局重排、操作移入行尾。

## 5. 未验证项与剩余风险

- 未单独执行 `npm run dev`；实际界面通过构建后的 Electron 应用 + Playwright 截图验证。开发模式未做人工点击走查。
- 未在 Windows 125% / 150% 显示缩放下验证；未做完整键盘-only 与读屏软件走查。
- 未执行 `npm run dist` / 打包产物检查；窗口图标在开发/构建目录结构下已验证，安装包内路径未实测。
- 视觉回归目前为人工截图复核，未引入像素级截图基线；临时检查规范已删除。
- 搜索性能测试使用 50ms 阈值，对机器负载较敏感；更早一次运行曾以 50.62ms 边界失败，单独重跑与最终 verify 均通过。
- 未提交、未归档 OpenSpec 变更；等待用户确认后再归档。

## 6. 安全与数据

- 未修改加密、密钥、IPC 契约或文件格式。
- 视觉检查仅使用 `example.test` 与假密码/PIN；截图仅存在于本地 `docs/ui-review/`，未上传。
- 未新增网络请求、远程字体、在线图标或遥测。
