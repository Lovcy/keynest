# 变更记录

本文件记录 KeyNest 的显著变更。版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### 变更

- 统一暖色设计系统，重构工作台布局与凭据卡片。
- 完善筛选计数、收藏反馈与凭据详情页。
- 开源仓库合规化：补充 README、LICENSE、SECURITY、CHANGELOG、CI 与依赖更新配置；清理历史中的内部文档与个人信息。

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