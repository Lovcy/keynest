# Design

## Context

现有安全基线已具备 `contextIsolation`、`sandbox`、`nodeIntegration: false`、导航/窗口/webview/权限拦截与单实例锁，CSP 已写入 `index.html`；但打包运行时没有加载前 CSP 校验，也没有禁用应用菜单中的开发入口。`LoggerService` 仍是空占位，代码中没有任何日志调用。E2E 目录只有占位文件，Playwright 未安装；`package.json` 版本仍为 `0.1.0`，尚无 0.2.0 发行产物。性能设计中的列表虚拟化尚未引入。详见 `proposal.md` 与各能力规格。

## Goals / Non-Goals

**Goals:**

- 让生产安全边界可验证：窗口配置、CSP、导航、权限、DevTools、菜单、单实例都有测试或明确的验收方式。
- 交付可测试、可轮转、默认脱敏的主进程日志服务，并接入启动与保存失败等固定事件。
- 用 Playwright + Electron 建立可重复的核心流程冒烟，覆盖创建、解锁、CRUD、搜索、锁定与导入导出。
- 用 500 条凭据基准量化首页与搜索性能，按门槛决定是否引入虚拟化。
- 产出 0.2.0 的 NSIS 与 Portable 产物及验收报告。

**Non-Goals:**

- 不做代码签名、自动更新、遥测或网络能力。
- 不扩展 macOS/Linux 打包。
- 不引入完整 T01–T14 E2E 矩阵，本次只做核心流程冒烟。
- 不改变 `.vault`、`settings.json` 数据格式，不做密码强度与深色主题。

## Decisions

### 1. 日志服务采用“纯脱敏函数 + 可注入文件写入器”

`LoggerService` 分为纯函数与文件写入两层：纯函数负责允许字段白名单、键名过滤与异常脱敏；文件写入器接收已脱敏记录，负责串行追加、轮转与失败降级。构造函数注入日志目录、时钟与文件系统依赖，便于用临时目录测试。写队列串行执行，调用方不等待日志完成；任何写入错误被捕获并计数，不向业务抛错。

**替代方案：** 直接在各调用处 `console.log`。放弃原因：无法统一脱敏、无法轮转，也无法测试敏感字段是否被丢弃。

### 2. 日志目录复用设置路径规则

安装版日志写入 `app.getPath('userData')/logs/app.log`；存在 `PORTABLE_EXECUTABLE_DIR` 时写入 `<portableDir>/data/logs/app.log`。目录创建失败时禁用文件输出，但仍保留内存中的脱敏事件计数供测试。轮转在追加前检查文件大小，达到 2 MB 时按 `app.log.1` → `.2` → `.3` 移位并删除最旧文件。

**替代方案：** 使用第三方日志库。放弃原因：引入供应链面且需要额外配置脱敏，收益低。

### 3. 安全加固保持现有集中策略，新增打包期校验与菜单控制

保留 `window-options.ts` 的统一 `webPreferences` 与 `security.ts` 的应用级拦截。新增两个可在 Node 环境测试的纯函数/薄封装：

- `validateCspHtml(html)`：检查 CSP meta 存在，`script-src` 仅 `'self'` 且不含 `'unsafe-inline'`/`'unsafe-eval'`，`connect-src 'none'`、`object-src 'none'`、`base-uri 'none'`、`form-action 'none'`、`frame-ancestors 'none'`。
- `configureApplicationMenu(isPackaged)`：打包环境调用 `Menu.setApplicationMenu(null)`；开发环境保留默认菜单。

启动顺序在打包环境调整为：读取 `out/renderer/index.html` 并校验 CSP → 校验失败则记录固定事件、`dialog.showErrorBox` 固定文案并退出，不创建窗口 → 校验通过再创建主窗口。开发环境跳过 CSP 校验，避免 Vite HMR 的内联与 WebSocket 被误判。

**替代方案：** 仅依赖 `index.html` 中的 CSP meta。放弃原因：无法发现打包资源被替换或构建配置误改；主进程校验提供第二道闸门。

### 4. E2E 使用 Playwright Electron，对话框通过主进程注入替身

新增开发依赖 `@playwright/test`（包含 Electron 驱动）。测试以 `_electron.launch({ args: ['.'] })` 启动已构建应用，用 `electronApp.evaluate` 在主进程替换 `dialog.showOpenDialog` / `showSaveDialog` 为按队列返回临时路径的替身，从而不弹出原生对话框。测试每次运行创建独立临时目录。

为隔离 `app.getPath('userData')`，主进程仅在 `!app.isPackaged` 且设置 `PW_E2E_USER_DATA_DIR` 时调用 `app.setPath('userData', dir)`；同一测试模式下跳过单实例锁，避免与本机正在运行的应用冲突。该分支不进入打包产物。

**替代方案：** 使用环境变量让 IPC handler 直接返回路径。放弃原因：会把测试逻辑放进业务 handler；对话框替身停留在 Electron 模块层，不改变生产代码路径。

### 5. 性能基准走真实 Electron 渲染，先测量后决定虚拟化

基准测试在 E2E 临时密码库中通过渲染进程构造 500 条凭据、1,000 个账号项的合法 payload，调用既有 `vault:save` 写入，再重新解锁进入首页。使用 `performance.mark`/`performance.measure` 记录解锁后首页首屏可见时间，并对固定关键词执行搜索测量响应时间；报告输出每次测量值、中位数、环境与阈值判定。

只有当首页首屏超过 500ms 或搜索超过 50ms 且确认瓶颈在列表渲染时，才引入 `@tanstack/react-virtual` 并重跑同一基准；否则报告记录“不引入”的决策。基准不加入默认 `verify`，避免每次提交都构建并启动应用。

**替代方案：** 用 jsdom + Testing Library 基准。放弃原因：与真实 Chromium 布局和首屏差异大，不足以支撑性能结论。

### 6. 发行脚本与版本集中管理

`package.json` 版本升至 `0.2.0`，electron-builder 继续使用现有 NSIS + Portable 双目标与 asar。新增/调整脚本：

- `test:e2e`：先 `npm run build`，再运行 Playwright。
- `benchmark`：构建后运行性能基准并输出 Markdown/控制台报告。
- `dist`：版本检查后产出两个 Windows x64 产物。
- `report:hashes`：计算 `dist/` 产物的 SHA-256 并写入交付报告素材。

无代码签名；交付报告明确“未知发布者”提示与哈希。打包检查确认 asar 清单不含 `src/`、测试、源码映射或凭据。

**替代方案：** 引入 electron-forge 或自建打包脚本。放弃原因：现有 electron-builder 配置已满足双产物，迁移收益低。

### 7. 交付验证与默认 verify 分离

默认 `npm run verify` 继续承担快速门禁（typecheck、lint、格式、单元/集成测试、OpenSpec）。M8 交付额外执行 `npm run test:e2e`、`npm run benchmark`、`npm run dist` 与产物启动检查，结果写入 `docs/M8-DELIVERY-REPORT.md`。报告包含版本、环境、命令、结果、产物路径与哈希、未验证项，不写入密码或真实路径。

**理由：** 若把 E2E 与打包放进默认 verify，每次小改动都需完整构建与分钟级测试，违背增量开发节奏。

## Risks / Trade-offs

- [Playwright 与 Electron 45 的兼容性差异] → 先实现单条创建流程冒烟验证启动与关闭，再扩展其余用例；锁定 Playwright 版本。
- [原生对话框无法直接自动化] → 在主进程替换 `dialog` 方法，测试中不依赖真实文件选择；同时保留手工走查产物启动。
- [测试环境变量进入生产代码] → 仅在非打包构建且显式设置变量时生效，并在代码注释与测试中断言打包路径不读取该变量。
- [性能阈值受机器影响] → 报告记录环境与多次测量，未达标时展示真实数值，不以单次异常值下结论。
- [日志轮转并发或权限失败] → 串行写队列、失败降级；单元测试覆盖轮转、不可写目录与敏感键丢弃。
- [打包需要下载 Electron/NSIS 资源，离线环境可能失败] → 报告中记录网络依赖；失败不伪造产物，如实列为未完成项。
- [版本升级影响现有用户数据] → 只修改应用版本，不改变磁盘格式；发布前用 0.1.0 生成的密码库验证 0.2.0 可打开。
- [E2E 使用真实系统剪贴板] → 本次冒烟不覆盖剪贴板复制，避免测试污染用户剪贴板；剪贴板行为继续由单元测试覆盖。

## Migration Plan

1. 先落地日志与安全校验，保持现有功能与默认 verify 全绿。
2. 引入 Playwright 与测试隔离环境，完成单条创建冒烟后再扩展。
3. 运行基准；未达标且确认渲染瓶颈时才引入虚拟化并复测。
4. 升级版本到 0.2.0，构建双产物，检查 asar 内容并用临时数据目录启动验证。
5. 生成交付报告与哈希；若发现回归，回退应用代码但保留报告中的真实失败记录，不发布未验证产物。

## Open Questions

无。E2E 与性能的具体断言值已由规格确定；打包网络依赖与签名缺失作为报告中的已知限制处理。
