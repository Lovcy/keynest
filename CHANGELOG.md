# 变更记录

本文件记录 KeyNest 的显著变更。版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### 变更

- 统一暖色设计系统，重构工作台布局与凭据卡片。
- 完善筛选计数、收藏反馈与凭据详情页。
- 开源仓库合规化：补充 README、LICENSE、SECURITY、CHANGELOG、CI 与依赖更新配置；清理历史中的内部文档与个人信息。
- 浏览器扩展随安装包与便携版分发到 `resources/extension`，`npm run dist` 会先构建扩展再打包。
- 扩展图标改用钥匣 logo，`extension/public/icons/` 提供 16 / 32 / 48 / 128 四种尺寸，`manifest.json` 的 `icons` 与 `action.default_icon` 指向这些文件。
- 设置页新增「浏览器扩展」安装引导：扩展目录、打开目录、Chrome/Edge 安装步骤与桥接注册状态。
- 新增 `extension:get-info` 与 `extension:reveal` IPC，均不接收渲染进程构造的路径。
- 浏览器扩展新增「保存到钥匣」：popup 保存表单（名称、类型、用户名、密码、网站链接、标签），可捕获当前页面登录字段预填；写入由桌面端界面按「站点 + 用户名」合并进当前密码库。
- 桥接协议新增只读 `GET_TAGS` 与写消息 `SAVE_CREDENTIAL`。写消息不在主进程落盘，由主实例转发给已打开的桌面端界面执行，界面仍是密码库的唯一写入者。
- 设置页新增「关于」卡片，显示应用版本、扩展版本与两者是否一致；扩展 manifest 的 `version` 改为构建时从 `package.json` 注入，应用与扩展版本不会再各自维护。
- 状态标签（已注册 / 未注册 / 可用 / 不可用 / 一致 / 不一致）改用设计系统的淡色底与边框：antd 默认由主色推导 `colorSuccessBg`，会得到 `#afbab2` 这类灰绿，现在在主题里显式取 `successBg` / `successBorder` 等 Token。
- 凭据页默认改为列表视图（网格切换保留）；主列表排序改为「置顶优先 → 创建时间倒序 → 更新时间倒序」，收藏不再参与排序。
- 凭据卡片底部新增创建时间（`YYYY-MM-DD`），与账号项数量、最近使用时间并列显示。
- 列表视图改为三列对齐：名称 / 标签（网站链接另起一行）/ 账号项·时间·操作。
- 移除首页「最近使用」预览区块，`lastUsedAt` 仍记录并显示在卡片底部。
- 移除「分类」：`Category`、`Credential.categoryId`、`VaultPayload.categories` 与预置的 7 个内置分类一并删除，凭据只用标签组织。payload schemaVersion 升到 5，旧密码库升级时丢弃分类数据。
- 侧栏「分类与标签」改名「标签管理」，只保留标签的新增 / 重命名 / 删除。
- 首页移除「全部分类」筛选与卡片上的分类标签；CSV 导入忽略 Chrome 的「文件夹」列。
- 凭据卡片底部不再显示「N 个账号项」，只保留创建时间与最近使用时间。
- 没有网址的凭据卡片：摘要行留出图标位置、操作区留出「打开网站」按钮位置，让各行摘要文字与右侧图标保持对齐。
- 没有网址时卡片摘要不再回退显示类型名（如「网站」），改为留白；类型已由卡片上的类型标签展示。

## [0.2.0] - 2026-12-19

### 安全

- 生产启动安全加固：打包环境菜单清空、加载前 CSP 文件校验、导航 / 窗口 / webview / 权限拦截。
- 结构化日志：白名单字段、敏感键丢弃、异常脱敏、2 MB × 3 轮转。

### 新增

- Playwright + Electron 核心流程 E2E：创建、解锁、凭据 CRUD、搜索、锁定清理、加密导入导出。
- 500 条凭据 / 1,000 账号项性能基准，引入窗口滚动虚拟化。
- Windows x64 NSIS 安装包与 Portable 免安装包。

### 修复

- 保持 `.vault` 容器格式与 payload schema 兼容，旧格式夹具可由 0.2.0 产物解锁。

[Unreleased]: https://github.com/Lovcy/keynest/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/Lovcy/keynest/releases/tag/v0.2.0