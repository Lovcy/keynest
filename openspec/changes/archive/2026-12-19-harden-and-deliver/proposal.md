# Proposal

## Why

M0–M7 已完成核心功能，但生产安全加固仍停留在框架默认值，主进程日志服务仍是占位，缺少可重复的端到端验收与性能证据，也尚未产出可分发的安装包。M8 的目标是把现有实现收敛为可交付版本：验证并补齐安全边界、建立脱敏日志、用真实 Electron 流程与规模数据验证质量，并产出 0.2.0 的 Windows 安装包与免安装包。

## What Changes

- **安全加固**：审计并补齐 Electron 安全基线，包括生产环境禁用 DevTools、精简应用菜单、CSP 加载前校验、导航/窗口/webview/权限拦截与单实例行为；为核心策略补回归测试。
- **主进程日志**：实现 `LoggerService`，只接受结构化白名单字段，按敏感键名丢弃，写入 `logs/app.log` 并在 2 MB 时轮转保留 3 份；接入启动、保存错误等固定事件，不记录秘密、完整 URL、用户名或 payload 片段。
- **E2E 冒烟**：新增 `@playwright/test` 与 Electron 启动夹具，覆盖创建密码库、错误/正确解锁、凭据 CRUD、搜索、锁定与导入导出关键路径；测试使用独立临时数据目录与假数据。
- **性能基准**：新增 500 条凭据的生成式基准，测量首页首屏与搜索响应；先产出基准报告，仅当未达到设计目标时才引入 `@tanstack/react-virtual` 做列表虚拟化。
- **交付打包**：版本号升至 `0.2.0`，使用 electron-builder 产出 NSIS 安装包与 Portable 免安装包；保持 asar、无自动更新、无代码签名，并在交付文档中如实提示 SmartScreen。
- **验收报告**：输出 M8 交付验收报告，记录执行命令、真实结果、产物路径、哈希与未验证项。

不纳入本次变更：代码签名证书采购、自动更新、macOS/Linux 打包、完整 T01–T14 全量 E2E、深色主题与密码强度提示。

## Capabilities

### New Capabilities

- `app-security-hardening`: 生产运行时安全边界，包括窗口配置、CSP 校验、导航/窗口/webview/权限拦截、开发工具与菜单限制、单实例行为。
- `app-logging`: 主进程结构化日志、敏感字段脱敏、固定事件接入、文件位置与轮转上限。
- `e2e-smoke`: 基于 Playwright 的 Electron 核心用户流程端到端冒烟验收与测试数据隔离。
- `performance-budget`: 500 条凭据规模下的首页与搜索性能基准、报告和虚拟化决策门槛。
- `release-delivery`: 0.2.0 版本、NSIS/Portable 产物、asar 与数据目录、无签名提示及交付验收报告。

### Modified Capabilities

无。本次不改变既有密码库、凭据、搜索、导入导出、设置与提醒的规格要求。

## Impact

- 代码：`src/main/services/logger.ts`、`src/main/index.ts`、`src/main/window.ts`、`src/main/security.ts`、`src/main/window-options.ts`；`src/test/` 下新增日志、安全与 E2E 测试；`package.json`、`electron-builder.yml`、`scripts/`。
- 依赖：新增开发依赖 `@playwright/test`；`@tanstack/react-virtual` 仅在性能门槛未通过时引入，并单独说明体积与供应链风险。
- 产物：`dist/` 下 NSIS 安装包与 Portable 可执行文件；`docs/` 下 M8 交付验收报告。
- 兼容性：`.vault`、`settings.json` 格式不变；版本号升级不影响已有数据；仍不引入网络请求、自动更新或遥测。
