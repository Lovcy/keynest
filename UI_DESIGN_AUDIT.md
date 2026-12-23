# 钥匣 · KeyNest · UI/UX 现状审计

- **审计日期**：2026-12-22
- **审计范围**：`src/renderer/` 全部页面、组件、样式、状态与相关测试；Electron 窗口配置；构建与 CSP 配置
- **审计方式**：只读。本阶段未修改任何业务代码、样式或数据结构
- **审计基线**：当前工作区内容（含已 `git add` 但未提交的 16 个文件改动，详见 §13.1）
- **上游依据**：`REQUIREMENTS.md` v0.2、`TECHNICAL_DESIGN.md` 文末 v0.2 修订、`AGENTS.md`、`docs/ARCHITECTURE.md`、`密码工作台_UI优化需求文档.pdf`、本轮 Warm Minimalism 设计要求

---

## 0. 结论摘要

1. **技术栈稳定且无需更换**：React 18 + Ant Design 5 + Zustand + HashRouter，单文件 `global.css`，没有 Less/Tailwind/CSS-in-JS 主题层。升级应建立在现有 `:root` 变量与 `ConfigProvider` 之上，而不是引入新框架。
2. **当前视觉已经接近目标风格**：纸白底 `#f7f5f0`、黄铜点缀、左侧浅色导航，与 Warm Minimalism 同源；本次是"收敛与统一"，不是重做。
3. **最严重的问题是"三套品牌色并存"**：AntD token `#9a6326`、CSS 主按钮 `#c08a45`、`--brass-500 #ad7330` 互不一致，导致主按钮、链接、图标、选中态不是同一个品牌色。
4. **目标色板存在可访问性风险**：辅助文字 `#77736B` 在页面底色上仅 **4.33:1**，低于 WCAG AA 4.5:1；品牌色 `#B98743` 配白字仅 **3.18:1**，14px 主按钮文字不达标。需要先决策再落地（见 §11、§15）。
5. **响应式规则实际不可达**：窗口 `minWidth: 1080`，而 CSS 断点是 `960px` 与 `720px`，打包应用中这两段规则永远不会触发；同时首页内容宽 1280、详情/设置宽 1080，页面之间不对齐。
6. **硬编码颜色破坏暖色体系**：搜索命中标签使用蓝色系（`#4a5a76 / #eef2f7 / #dde5ef`），头像首字使用随机 HSL 色相（截图中出现绿色头像），与暖米白/香槟金冲突。
7. **交互缺口集中在表单与异步反馈**：编辑抽屉关闭即丢弃草稿、无未保存提醒；表单校验只有顶部单条 Alert；设置保存无成功反馈；关闭密码库无二次确认。
8. **测试对 DOM 结构有耦合**：单测依赖 `.credential-card-head/content/footer`、`.ant-modal`、`.ant-select-item-option`、`data-testid`；E2E 依赖 `.credential-avatar`、按钮可访问名称与中文文案。任何结构调整必须同步核对测试。

---

## 1. 技术栈与版本

| 类别 | 选型 | 版本（`package.json`） | UI 相关说明 |
| --- | --- | --- | --- |
| 桌面运行时 | Electron | `^45.8.2` | Windows 原生窗口，`autoHideMenuBar: true` |
| 框架 | React / React DOM | `^18.3.1` | 函数组件 + Hooks |
| 组件库 | Ant Design | `^5.29.3` | 唯一 UI 组件库，CSS-in-JS token 机制 |
| 图标 | `@ant-design/icons` | `^5.6.1` | 唯一图标来源，未引入其他图标库 |
| 状态 | Zustand | `^5.1.0` | `session / vault / ui / settings` 四个 store |
| 路由 | `react-router-dom` | `^6.30.6` | `HashRouter` |
| 虚拟滚动 | `@tanstack/react-virtual` | `^3.15.4` | 仅"全部凭据"网格使用 |
| 校验 | zod | `^3.25.76` | 主进程/共享 schema，不参与 UI 校验 |
| 构建 | electron-vite / Vite | `^6.0.0` / `^8.4.4` | 别名 `@shared`、`@renderer` |
| 类型 | TypeScript | `^5.9.3` | strict |
| 测试 | Vitest / Testing Library / Playwright | `^5.1.2` / `^16.3.3` / `^1.66.1` | jsdom 组件测试 + Electron E2E |
| 样式方案 | 原生 CSS | 单文件 `global.css`（728 行） | **无** CSS Modules、Less、Sass、Tailwind、styled-components |

**结论**：没有需要替换的技术栈；设计系统应落在 CSS 变量 + AntD token 两层，不新增依赖。

---

## 2. 渲染入口与运行边界

| 项 | 现状 | 对 UI 的影响 |
| --- | --- | --- |
| 入口 | `src/renderer/index.html` → `main.tsx` → `App.tsx` | 单页应用，无服务端渲染 |
| 语言 | `<html lang="zh-CN">` | 中文字体与标点按中文渲染 |
| CSP | `default-src 'self'`；`style-src 'self' 'unsafe-inline'`；`img-src 'self' data: blob:`；`font-src 'self' data:`；`connect-src 'none'` | 允许 AntD 运行时注入样式与 data URL 图片；**禁止远程字体、CDN、在线图标** |
| 窗口 | `1280 × 800`，`minWidth 1080`，`minHeight 720` | 桌面优先；实际可用内容宽度下限约 856px |
| 窗口装饰 | 原生边框，`autoHideMenuBar` | 无自绘标题栏，页面不需要为标题栏预留高度 |
| 图标 | `resources/icon.png`（窗口）+ `src/renderer/src/assets/icon.png`（侧栏品牌） | 侧栏已有品牌位，欢迎/解锁页尚未使用 |
| 主题标记 | `documentElement.dataset.theme / resolvedTheme` | 当前只输出浅色，深色未实现 |

---

## 3. 设计变量现状

### 3.1 CSS 变量（`src/renderer/src/styles/global.css:5-48`）

| 变量 | 值 | 用途 |
| --- | --- | --- |
| `--rail-bg` | `#f1eee7` | 左侧栏背景 |
| `--rail-bg-hover` | `#e9e4d9` | 侧栏悬停 |
| `--rail-bg-active` | `#e5dfd3` | 侧栏选中 |
| `--rail-text` | `#3a423f` | 侧栏正文 |
| `--rail-text-muted` | `#7c847f` | 侧栏辅助文字 |
| `--rail-icon` | `#8a5722` | 侧栏图标 |
| `--rail-border` | `#e3ded3` | 侧栏分割线 |
| `--rail-danger` | `#8f3a30` | 危险入口文字 |
| `--rail-danger-bg` | `#f2e0db` | 危险入口悬停底 |
| `--brass-700` | `#8a5722` | 深黄铜文字 |
| `--brass-600` | `#9a6326` | 黄铜（与 token 主色相同） |
| `--brass-500` | `#ad7330` | 选中条、焦点描边 |
| `--brass-200` | `#e9d9c2` | 浅黄铜边框 |
| `--brass-100` | `#f4ebdd` | 浅黄铜底 |
| `--paper` | `#f7f5f0` | 页面背景 |
| `--surface` | `#ffffff` | 卡片背景 |
| `--line` | `#e3ded3` | 常规分割线 |
| `--line-soft` | `#ece7dd` | 弱分割线 |
| `--text-900` | `#1f2422` | 主文字（偏冷黑绿） |
| `--text-600` | `#59625e` | 辅助文字（偏冷灰绿） |
| `--danger` | `#a5372c` | 危险色 |
| `--rail-w` | `224px` | 侧栏宽度 |
| `--rail-w-compact` | `76px` | 紧凑侧栏宽度 |

### 3.2 AntD `ConfigProvider` token（`src/renderer/src/App.tsx:21-50`）

| token | 值 | 与 CSS 变量关系 |
| --- | --- | --- |
| `colorPrimary` / `colorInfo` | `#9a6326` | 等于 `--brass-600`，但**不等于**主按钮实际色 |
| `colorLink` | `#8a5722` | 等于 `--brass-700` |
| `colorSuccess` | `#3f7a5a` | 冷绿，无对应变量 |
| `colorWarning` | `#a9741f` | 无对应变量 |
| `colorError` | `#a5372c` | 等于 `--danger` |
| `colorBgLayout` | `#f7f5f0` | 等于 `--paper` |
| `colorBgContainer` | `#ffffff` | 等于 `--surface` |
| `colorBorder` | `#e3ded3` | 等于 `--line` |
| `colorBorderSecondary` | `#ece7dd` | 等于 `--line-soft` |
| `colorText` | `#1f2422` | 等于 `--text-900` |
| `colorTextSecondary` | `#59625e` | 等于 `--text-600` |
| `colorTextTertiary` | `#8b938f` | 无对应变量 |
| `borderRadius` / `borderRadiusLG` | `10` / `14` | CSS 中另有 6/7/8/9/12 |
| `controlHeight` | `36` | 大号控件用 AntD `size="large"`（40） |
| `fontSize` | `14` | — |
| `fontFamily` | Segoe UI / Microsoft YaHei UI / PingFang SC | 与 CSS `:root` 重复声明 |
| `boxShadowSecondary` | `0 14px 36px rgb(31 36 34 / 10%)` | 与卡片阴影不同源 |
| `components.Layout.siderBg` | `#1b1f1e` | **未使用**（项目未使用 AntD Layout Sider） |
| `components.Tag.defaultBg/defaultColor` | `#f4ebdd` / `#7a5220` | 与 CSS chip 样式并行 |

### 3.3 硬编码颜色与一次性样式

| 位置 | 值 | 问题 |
| --- | --- | --- |
| `global.css:137` | `#c08a45` | 主按钮实际色，与 token 主色 `#9a6326` 不同 |
| `global.css:144-145` | `#b8813c` | 主按钮悬停色，第三套黄铜 |
| `global.css:450` | `rgb(31 36 34 / 8%)` | 卡片阴影基于旧文字色 |
| `global.css:538-541` | `#4a5a76` / `#eef2f7` / `#dde5ef` | 搜索命中标签使用冷蓝，与暖色体系冲突 |
| `global.css:641` | `rgb(154 99 38 / 12%)` 径向渐变 | 登录页背景渐变（轻量，可保留但需纳入规范） |
| `global.css:648` | `rgb(31 36 34 / 8%)` | 登录卡片阴影 |
| `CredentialAvatar.tsx:11-14` | `hsl(seed % 360 42% 42%)` | 头像首字随机色相，会出现绿/蓝/紫，破坏品牌一致性 |
| `App.tsx:48` | `#1b1f1e` | 未使用的深色 sider token |
| `CredentialDetailPage.tsx:242` | `Typography.Text code` | 密码/PIN 使用代码样式，与其他字段排版不一致（但可读性尚可） |

### 3.4 现状与目标规范的差异

| 目标变量 | 目标值 | 现值 | 差异 |
| --- | --- | --- | --- |
| 页面背景 | `#F7F5F0` | `#f7f5f0` | 已一致 |
| 卡片背景 | `#FFFFFF` | `#ffffff` | 已一致 |
| 品牌主色 | `#B98743` | `#9a6326`（token）/ `#c08a45`（按钮） | **不一致，需统一** |
| 主色悬停 | `#95652D` | `#b8813c`（按钮） | **不一致** |
| 选中背景 | `#EAE4D8` | `#e5dfd3`（侧栏选中）/ `#f4ebdd`（浅黄铜） | **不一致** |
| 主要文字 | `#342F28` | `#1f2422`（偏冷绿黑） | **色相不同** |
| 辅助文字 | `#77736B` | `#59625e`（偏冷）/ `#7c847f` | **色相不同** |
| 分割线 | `#E7E3DC` | `#e3ded3` / `#ece7dd` | 接近但不同 |

> 目标色板整体比现状更"暖、更棕"；直接替换会影响所有页面文字与分割线，属于全局视觉变更，必须一次性统一，避免新旧混用。

---

## 4. 组件体系与复用关系

### 4.1 组件清单

| 层 | 组件 | 路径 | 行数 | 复用位置 |
| --- | --- | --- | --- | --- |
| 布局 | `VaultShell` | `components/layout/VaultShell.tsx` | 202 | 解锁后所有页面（`/vault`、详情、设置） |
| 布局 | `SessionBridge` | `components/SessionBridge.tsx` | 161 | 全局，引导/锁定/活动心跳 |
| 布局 | `ClipboardNotifier` | `components/ClipboardNotifier.tsx` | 17 | 全局，剪贴板清理提示 |
| 凭据 | `CredentialCard` | `components/credentials/CredentialCard.tsx` | 279 | 首页收藏 / 最近使用 / 全部凭据（3 处） |
| 凭据 | `CredentialFormDrawer` | `components/credentials/CredentialFormDrawer.tsx` | 601 | `VaultShell`（新建）+ 详情页（编辑） |
| 凭据 | `CredentialImagePicker` | `components/credentials/CredentialImagePicker.tsx` | 78 | 编辑抽屉 |
| 凭据 | `CredentialAvatar` | `components/credentials/CredentialAvatar.tsx` | 41 | 卡片、详情、图片选择器 |
| 凭据 | `CategoryTagManagerModal` | `components/credentials/CategoryTagManagerModal.tsx` | 314 | `VaultShell` |
| 凭据 | `DeleteCredentialModal` | `components/credentials/DeleteCredentialModal.tsx` | 36 | 详情页 |
| 迁移 | `TransferDialog` | `components/transfer/TransferDialog.tsx` | 30 | `VaultShell` |
| 迁移 | `ExportPanel` / `ImportPanel` | `components/transfer/*` | 164 / 389 | 迁移弹窗内 |
| 通用 | `IconButton` | `components/ui/IconButton.tsx` | 38 | 卡片 3 个操作、详情返回 |
| 占位 | `PagePlaceholder` | `components/PagePlaceholder.tsx` | 16 | 404 |

### 4.2 复用关系图

```text
App
├─ ConfigProvider(theme) / AntdApp
└─ HashRouter
   └─ SessionBridge
      ├─ ClipboardNotifier
      └─ Routes
         ├─ /welcome        WelcomePage        ── Card(auth-card)
         ├─ /create         CreateVaultPage    ── Card(auth-card) + Form
         ├─ /open           OpenVaultPage      ── Card(auth-card) + Form
         ├─ /locked         LockedScreen       ── Card(auth-card) + Form
         ├─ VaultShell
         │  ├─ rail: 品牌 / 添加凭据 / 导航 / 设置 / 锁定 / 关闭
         │  ├─ Outlet
         │  │  ├─ /vault                     HomePage
         │  │  │  ├─ SectionHeading (本地)
         │  │  │  └─ CredentialCard × N
         │  │  ├─ /vault/credentials/:id     CredentialDetailPage
         │  │  │  ├─ CredentialFormDrawer (编辑)
         │  │  │  └─ DeleteCredentialModal
         │  │  └─ /vault/settings            SettingsPage
         │  ├─ CredentialFormDrawer (新建)
         │  ├─ CategoryTagManagerModal
         │  └─ TransferDialog → ExportPanel / ImportPanel
         └─ *                PagePlaceholder
```

### 4.3 公共组件的改动风险

| 组件 | 被谁使用 | 改动风险 |
| --- | --- | --- |
| `IconButton` | 卡片（打开网站/收藏/更多）、详情返回 | 改动尺寸/颜色会影响首页与详情两处；**只允许加变体，不改默认语义** |
| `CredentialAvatar` | 卡片、详情、图片选择器 | 改圆角/尺寸策略会同时影响三处；E2E 依赖 `.credential-avatar` |
| `CredentialFormDrawer` | 新建与编辑 | 两处入口共享；改动需同时验证"新建"和"编辑" |
| `CredentialCard` | 首页 3 个区域 | 收藏/最近/全部共用，改动天然一致；但需注意最近使用区不虚拟化 |
| `ConfigProvider` token | 全部 AntD 组件 | 全局影响；必须配合 `npm run verify` 与组件测试 |

---

## 5. 路由与页面结构

| 路由 | 页面 | 外壳 | 主内容类名 | 关键组件 |
| --- | --- | --- | --- | --- |
| `/` | `EntryRedirect` | 无 | `.boot-screen` | `Spin` |
| `/welcome` | `WelcomePage` | 无 | `.auth-shell` + `.auth-card` | `Card`、`Button`、`Alert` |
| `/create` | `CreateVaultPage` | 无 | `.auth-shell` + `.auth-card` | `Form`、`Input.Password`、`Select` |
| `/open` | `OpenVaultPage` | 无 | `.auth-shell` + `.auth-card` | `Form`、`Input.Password` |
| `/locked` | `LockedScreen` | 无 | `.auth-shell` + `.auth-card` | `Form`、`Input.Password` |
| `/vault` | `HomePage` | `VaultShell` | `.home-shell .home-page` | 搜索/筛选、`CredentialCard`、`Empty`、虚拟网格 |
| `/vault/credentials/:id` | `CredentialDetailPage` | `VaultShell` | `.home-shell` | `Card`、账号项块、抽屉、删除确认 |
| `/vault/settings` | `SettingsPage` | `VaultShell` | `.home-shell` | 5 个 `Card`、`Descriptions`、`Switch`、`Radio` |
| `*` | `PagePlaceholder` | 无 | `.page-placeholder` | 404 占位 |

**观察**：

- 欢迎/创建/打开/锁定四页结构高度相似（居中卡片 + 表单），但没有共享的 `AuthLayout` 组件，样式靠 `.auth-*` 类复用。
- 欢迎页没有品牌图标；解锁后侧栏有品牌图标，品牌呈现不一致。
- 设置页是 5 张卡片纵向堆叠，没有分组导航或锚点，内容变长后浏览成本高。

---

## 6. 布局与响应式现状

### 6.1 工作台骨架

```css
.vault-layout { display: grid; grid-template-columns: 224px minmax(0, 1fr); }
.vault-main   { height: 100%; overflow-y: auto; }
```

- 左侧栏固定 224px，右侧内容区独立滚动。
- 侧栏在 `max-width: 960px` 时收窄到 76px，并隐藏文字（仅保留图标）。
- 内容区 `.home-shell` 内边距 `32px 40px 64px`。

### 6.2 内容宽度不一致

| 选择器 | `max-width` | 使用页面 |
| --- | --- | --- |
| `.home-shell` | `1080px` | 详情、设置 |
| `.home-page` | `1280px`（后声明，覆盖 `.home-shell`） | 首页 |
| `.vault-main-alert` | `1080px` | 全局错误条 |

结果：首页内容比详情/设置宽 200px；全局错误条又与首页不对齐。同时 `.home-shell { margin: 0 }` 使宽屏下内容靠左，右侧留白较大（截图可见）。

### 6.3 断点不可达

| 断点 | 规则 | 实际是否触发 |
| --- | --- | --- |
| `≤ 960px` | 侧栏 76px、隐藏品牌文字、内容 padding 20px | **否**（窗口最小宽度 1080） |
| `≤ 720px` | 筛选器拉伸、详情标题 24px、操作区换行 | **否**（同上） |

除非降低 `minWidth`，否则这两段响应式代码在打包应用中不会生效；浏览器开发模式（无窗口最小宽度）才可见。

### 6.4 网格与虚拟化

- `getCredentialGridColumns`（`lib/grid.ts`）：最小卡片 288px、间距 16px、最多 3 列。
- 实际列数：窗口 1080 → 内容约 776px → **2 列**；窗口 1280 → 约 976px → **3 列**。
- "全部凭据"使用 `useVirtualizer`，行高估算 212px（卡片最小高 196 + 行间距 16）。
- **收藏区、最近使用区不虚拟化**：收藏数量无上限，可能拉长页面；最近使用固定 6 条。
- 虚拟化与非虚拟化分支都渲染 `.credential-grid`，测试通过 `data-testid="credential-grid"` 定位。

### 6.5 溢出与长文本

| 场景 | 现状 | 风险 |
| --- | --- | --- |
| 卡片名称 | 单行省略 + Tooltip | 合理 |
| 卡片摘要（网址/平台） | 单行省略 + `title` | 合理 |
| 标签 | 最多 2 个 + `+N`，容器 `nowrap + overflow:hidden` | 合理，但匹配标签 `max-width:60%` 可能挤压 |
| 详情标题 | `overflow-wrap: anywhere` | 合理 |
| 详情网址 | `word-break: break-all` | 合理 |
| 侧栏名称 | 单行省略 | 合理 |
| 最近密码库路径 | `ellipsis maxWidth 320` | 合理 |

---

## 7. 弹窗、抽屉与表单现状

| 组件 | 类型 | 宽度 | 底部操作 | 危险确认 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `CredentialFormDrawer` | Drawer | 680 | `footer` + `float:right` 的取消/保存 | 类型切换、删除账号项各有嵌套 Modal | 无未保存提醒 |
| `CategoryTagManagerModal` | Modal | 680 | 无 footer，`Tabs` 内操作 | 删除分类/标签各有确认 Modal，并显示影响条数 | 名称校验错误显示在顶部 Alert |
| `TransferDialog` | Modal | 720 | 无 footer，面板内按钮 | 导入覆盖同库需勾选确认 | 无进度条 |
| `DeleteCredentialModal` | Modal | 默认（约 520） | 删除/取消 | 显示名称与账号项数量 | 合规 |
| 账号项选择 Modal | Modal | 默认 | 无 footer，按钮列表 | 否 | 无搜索，账号项多时较长 |
| 类型切换 Modal | Modal | 默认 | 确认切换/取消 | 列出将丢弃字段 | 合规 |
| 删除账号项 Modal | Modal | 默认 | 删除/取消 | 合规 | — |
| 分类/标签删除 Modal | Modal | 默认 | 删除/取消 | 显示影响条数 | 合规 |

### 表单现状

| 表单 | 实现 | 校验方式 | 错误呈现 |
| --- | --- | --- | --- |
| 创建密码库 | AntD `Form` + rules | 字段级 rules | 字段下方红字（规范） |
| 打开/解锁 | AntD `Form` + rules | 必填 | 字段下方红字 |
| 凭据编辑 | AntD `Form` 仅作布局 | **手动校验** | 顶部单条 `Alert`，无字段定位 |
| 设置页改密 | 原生 state | 手动校验 | 顶部单条 `Alert` |
| 导入/导出 | 原生 state | 手动校验 | 顶部单条 `Alert` |

### 已识别的交互缺口

1. **抽屉无未保存修改提醒**：点击遮罩、右上角关闭、Esc 都会直接丢弃草稿。
2. **凭据表单无字段级错误**：名称/网址/标签错误只显示在顶部，用户需要自行寻找字段。
3. **关闭密码库无二次确认**：`VaultShell.handleClose` 直接调用 `vault.close` 并回到欢迎页；属于不可逆的会话操作。
4. **设置保存无成功反馈**：`Switch`/`Select`/`Radio` 修改后静默持久化，失败才显示错误。
5. **导入无进度**：只有按钮 loading；解密、备份、保存三个阶段没有阶段提示。
6. **导出无结果定位**：成功后只显示 Alert，不展示文件名/大小/位置摘要。
7. **图片上传无预览放大**：仅 56px 头像预览。

---

## 8. 图标库与使用规范

- **唯一来源**：`@ant-design/icons`，未使用其他图标库或 emoji。
- **风格**：以 `Outlined` 为主；`Filled` 仅用于状态切换（`StarFilled` 收藏、`PushpinFilled` 置顶）。
- **尺寸**：侧栏 16px、区块标题 16px、卡片元信息 13px、按钮内随 AntD。
- **颜色**：侧栏图标 `--rail-icon`；区块图标 `--brass-600`；其余继承文字色。
- **Tooltip 覆盖**：`IconButton` 强制要求 `tooltip`，已覆盖卡片 3 个图标操作与详情返回。
- **例外**：
  - 抽屉内"显示/隐藏"是文字按钮，不是图标按钮；
  - 详情页"复制"使用带图标+文字的 link 按钮；
  - 卡片"更多操作"通过 `Dropdown` 提供文字菜单。
- **结论**：图标体系本身一致，主要问题是**颜色不统一**（品牌色三套值）与**操作形态不统一**（图标 vs 文字链接）。

---

## 9. 交互状态现状

| 状态 | 现状 | 缺口 |
| --- | --- | --- |
| Hover | 卡片上浮 1px + 阴影；侧栏/图标按钮换底色；按钮 AntD 默认 | 详情账号项、设置卡片无悬停反馈 |
| Active | 图标按钮 `--brass-200`；卡片无按下态 | 卡片按下无反馈 |
| Focus | 侧栏链接/卡片/按钮有 2px 黄铜描边；输入框 AntD 默认 | 焦点色未统一到目标品牌色；`Card` 无 `role` |
| Disabled | 侧栏 `opacity: .55`；按钮 AntD 默认 | 危险入口禁用态对比度偏低 |
| Loading | 按钮 `loading`；图片选择器；导入/导出；引导页 `Spin` | 无骨架屏；`Spin tip` 是否显示需实测 |
| Success | `message.success`、`Alert success` | 设置保存无成功提示；导出成功无位置摘要 |
| Error | `Alert error`、`message.error` | 表单错误不定位字段；错误条位置在内容顶部，长页面需滚动才可见 |

---

## 10. 可访问性现状

**已具备**：

- `IconButton` 提供 `aria-label` / `aria-pressed`。
- 卡片可 Tab 聚焦，`Enter` / `Space` 打开详情；`aria-label` 包含凭据名称。
- 侧栏 `nav` / `aside` 有 `aria-label`；区块标题使用语义化 `Typography.Title`。
- 支持 `prefers-reduced-motion`，全局关闭动画。
- 密码输入框默认遮挡（主密码、导入/导出密码）。

**缺口**：

| 问题 | 说明 |
| --- | --- |
| 对比度 | `#77736B` 在 `#F7F5F0` 上 4.33:1；`#B98743` 配白字 3.18:1；侧栏 `#7C847F` 在 `#F1EEE7` 上 3.32:1；警告色 `#A9741F` 在白底上 4.03:1 |
| 角色语义 | 可点击 `Card` 没有 `role="button"`，读屏可能只识别为分组 |
| 错误提示 | 顶部 `Alert` 未与具体字段关联（无 `aria-describedby`） |
| 状态播报 | `message` 由 AntD 提供，但保存成功/设置生效没有播报 |
| 焦点顺序 | 抽屉/弹窗由 AntD 管理焦点陷阱；嵌套 Modal（抽屉内）需实测 |
| 目标尺寸 | 图标按钮 32px 达标；标签、文字链接较小但可接受 |

---

## 11. 目标色板的对比度实测

| 前景 / 背景 | 对比度 | WCAG AA（正文 4.5:1） | 结论 |
| --- | --- | --- | --- |
| `#342F28` / `#F7F5F0` | **12.17** | 通过 | 主文字安全 |
| `#77736B` / `#F7F5F0` | **4.33** | **不通过** | 辅助文字在页面底色上略低 |
| `#77736B` / `#FFFFFF` | **4.72** | 通过 | 卡片内辅助文字安全 |
| `#7C847F` / `#F1EEE7` | **3.32** | **不通过** | 侧栏 11px 提示文字现状不达标 |
| `#77736B` / `#F1EEE7` | **4.07** | **不通过** | 目标辅助文字在侧栏底色上仍不足 |
| `#A9741F` / `#FFFFFF` | **4.03** | **不通过** | 警告文字 13px 略低 |
| `#B98743` / `#FFFFFF` | **3.18** | **不通过** | 不能作为 14px 正文色 |
| `#FFFFFF` / `#B98743` | **3.18** | **不通过** | 14px 主按钮白字不达标 |
| `#FFFFFF` / `#95652D` | **5.03** | 通过 | 主按钮使用深一档品牌色可达标 |
| `#342F28` / `#EAE4D8` | **10.48** | 通过 | 选中态文字安全 |
| `#95652D` / `#F7F5F0` | **4.61** | 通过 | 品牌色作为文字可用 |
| `#B98743` / `#EAE4D8` | **2.51** | 不通过 | 品牌色不要直接压在选中底上做文字 |

**候选替代值（若需要满足 AA）**：

| 用途 | 规范值 | 可选修正 | 对比度（纸白底） |
| --- | --- | --- | --- |
| 辅助文字 | `#77736B` | `#6B665E` | **5.23** |
| 辅助文字（更保守） | `#77736B` | `#67635B` | **5.49** |
| 侧栏辅助文字 | `#7C847F` | `#6B665E` | 侧栏底 **4.92** |
| 警告文字 | `#A9741F` | `#96631A` | 白底 **5.13** / 警告底 **4.65** |
| 主按钮填充 | `#B98743` | `#95652D` | 白字 **5.03** |
| 品牌文字/链接 | `#B98743` | `#95652D` | **4.61** |

> 决策点：是"严格使用规范色值并接受 AA 例外"，还是"保留品牌色作为填充/装饰，文字与按钮改用深一档"。见 §15 问题 1。

---

## 12. 问题清单（按优先级）

### P0 · 设计系统一致性 / 可访问性

| ID | 问题 | 证据 | 影响 |
| --- | --- | --- | --- |
| AUD-01 | 品牌色三套值并存（`#9a6326` / `#c08a45` / `#ad7330`） | `App.tsx:23`、`global.css:137,144,205` | 主按钮、链接、图标、选中条不是同一品牌色 |
| AUD-02 | 辅助文字/侧栏提示/警告文字对比度不足 | §11 | 12–13px 文字可读性不达标（4.33 / 3.32 / 4.03） |
| AUD-03 | 品牌色配白字对比度不足 | §11 | 14px 主按钮文字不达标 |
| AUD-04 | 响应式断点不可达 | `window.ts:9`（minWidth 1080）vs `global.css:658,697` | 窗口缩放时布局不会进入紧凑模式 |
| AUD-05 | 内容宽度不一致（1080 / 1280 / 1080） | `global.css:240,247,252` | 首页与详情/设置左右边缘不对齐 |
| AUD-06 | 硬编码冷色与随机色相 | `global.css:538-541`、`CredentialAvatar.tsx:11-14` | 暖色体系被蓝色标签、绿色头像打断 |
| AUD-07 | 圆角/字号/间距无统一阶梯 | `global.css` 多处 6/7/8/9/10/12/14 | 视觉细节不统一，维护成本高 |

### P1 · 交互与信息架构

| ID | 问题 | 证据 | 影响 |
| --- | --- | --- | --- |
| AUD-08 | 抽屉关闭即丢弃草稿 | `CredentialFormDrawer.tsx:295-309` | 误关导致编辑丢失 |
| AUD-09 | 表单无字段级错误 | `CredentialFormDrawer.tsx:238-290` | 用户不知道错在哪 |
| AUD-10 | 关闭密码库无二次确认 | `VaultShell.tsx:95-115` | 危险操作缺少确认 |
| AUD-11 | 设置保存无成功反馈 | `SettingsPage.tsx:164-230` | 用户不确定是否生效 |
| AUD-12 | 导入无阶段进度 | `ImportPanel.tsx:154-212` | 大文件导入时反馈不足 |
| AUD-13 | 收藏区未虚拟化、无上限 | `HomePage.tsx:121-124,322-336` | 收藏多时页面过长 |
| AUD-14 | 卡片与详情操作形态不统一 | `CredentialCard.tsx:191-214` vs `CredentialDetailPage.tsx:107-133` | 同类操作视觉权重不一致 |
| AUD-15 | 品牌呈现不一致（欢迎页无图标） | `WelcomePage.tsx:62-77` vs `VaultShell.tsx:120-128` | 首次打开缺少品牌锚点 |
| AUD-16 | 设置页缺少分组导航 | `SettingsPage.tsx:335-377` | 长页面浏览成本高 |

### P2 · 细节与打磨

| ID | 问题 | 证据 | 影响 |
| --- | --- | --- | --- |
| AUD-17 | 无骨架屏，仅 `Spin` | `SessionBridge.tsx:152-158` | 启动/加载体验一般；`tip` 是否显示需实测 |
| AUD-18 | 空状态样式单一 | `HomePage.tsx:360-378`、`CredentialDetailPage.tsx:187-190` | 缺少引导性插图/说明 |
| AUD-19 | 未使用 token 残留 | `App.tsx:48` | 维护噪音 |
| AUD-20 | 详情密码使用 `code` 样式 | `CredentialDetailPage.tsx:242` | 与字段排版不一致 |
| AUD-21 | 卡片无按下态 | `global.css:435-457` | 点击反馈弱 |
| AUD-22 | 图片无放大预览 | `CredentialImagePicker.tsx:41-59` | 无法确认上传内容 |

---

## 13. 回归影响面

### 13.1 工作区状态

当前 `git status` 显示 16 个文件已暂存未提交（上一轮 UI 重构与图标接入），包括：

- `CredentialDetailPage.tsx`（225 行改动）、`global.css`（+111）、`CredentialCard.tsx`、`VaultShell.tsx`；
- 新增 `resources/icon.png`、`src/renderer/src/assets/icon.png`、`window-icon.test.ts`；
- 相关单测与 E2E 同步修改。

**建议**：开始 UI 升级前先提交或暂存这批改动，确保后续变更可独立回滚；本审计基于当前工作区内容。

### 13.2 测试对 UI 的耦合

| 测试 | 依赖 | 变更时注意 |
| --- | --- | --- |
| `home-credentials.test.tsx` | `.credential-card-head/content/footer`、`data-testid="credential-card"` | 改卡片结构需同步 |
| `home-search.test.tsx` | `.ant-select-item-option`、`data-testid="all-credentials"` | 改筛选器需同步 |
| `credential-detail.test.tsx` | `.ant-modal`、`.ant-card`、`getByText('凭据信息')` | 改详情卡片标题需同步 |
| `credential-form.test.tsx` | `.ant-select-item-option`、`.ant-modal` | 改抽屉表单需同步 |
| `vault-shell.test.tsx` | 侧栏按钮名称、`data-testid` | 改导航文案需同步 |
| `icon-button.test.tsx` | Tooltip、`aria-pressed` | 改 IconButton 需同步 |
| `settings-page.test.tsx` | `.ant-select-item-option`、卡片标题 | 改设置分组需同步 |
| `transfer-export/import.test.tsx` | 按钮名称、Alert 文案 | 改导入导出流程需同步 |
| E2E `credentials.spec.ts` | `.credential-avatar`、`.credential-detail-header`、按钮可访问名称、中文空态文案 | 改结构/文案需同步 |

### 13.3 验证门禁

- 任何增量完成前必须运行 `npm run verify`（typecheck + lint + format + test + openspec validate）。
- UI 改动后必须实际运行 `npm run dev` 检查；无法运行时须在汇报中说明。
- 新增/修改 IPC 或数据字段不在本次范围；本次不应触碰主进程与共享数据模型。

---

## 14. 不可越界项（本次 UI 升级）

来自 `AGENTS.md` 与本次任务约束：

1. 不修改密码库数据结构、schemaVersion、加密/解密逻辑。
2. 不改变现有业务功能与行为（新建、编辑、删除、收藏、置顶、复制、打开网站、快捷登录、锁定、导入导出、改密）。
3. 不删除现有字段，不改变 IPC 参数。
4. 不引入新的大型 UI 框架、图标库、远程字体、CDN。
5. 不放宽 `contextIsolation`、`sandbox`、`nodeIntegration: false`、CSP、导航拦截。
6. 不在列表/搜索/收藏/最近使用中展示密码、PIN、完整卡号或备注全文。
7. 不通过硬编码为单个页面复制样式；公共组件改动必须先盘点引用面。
8. 不使用大面积渐变、重阴影、玻璃拟态；不混搭图标风格。
9. 不为了视觉效果破坏键盘可达性、焦点可见性与危险操作确认。

---

## 15. 待确认问题

1. **色板落地方式**：严格使用 `#77736B` / `#B98743` 并接受 AA 例外，还是允许把辅助文字调整为 `#6B665E`、主按钮填充改为 `#95652D`（保留 `#B98743` 作品牌装饰/选中态）？
2. **响应式目标**：是否允许把窗口 `minWidth` 从 1080 降到 960（或 900），让紧凑侧栏真正可用？还是保持 1080 并删除不可达断点、只保证 1080–2560 区间？
3. **网格/列表视图**：需求提到"增加网格和列表视图的合理设计"。当前没有列表视图能力，是否允许新增一个纯前端视图切换（不改数据/排序）？还是本期只做网格？
4. **未保存提醒**：抽屉关闭时采用"确认弹窗（放弃/继续编辑）"，还是"仅在有修改时提示 + 支持 Esc 取消"？
5. **设置页结构**：是否允许把 5 张卡片改为分组（安全 / 数据 / 应用）+ 左侧锚点导航？这会改变页面结构但不改业务。
6. **品牌呈现**：欢迎/创建/打开/锁定页是否统一加入应用图标与品牌标题（复用侧栏图标），还是保持纯文字？
7. **深色模式**：本轮是否明确不做（当前只浅色）？
8. **实施流程**：确认后是否按 `AGENTS.md` 先创建 OpenSpec 变更（`/openspec-propose`），再分阶段实施？
