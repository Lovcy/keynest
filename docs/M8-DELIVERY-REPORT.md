# M8 交付验收报告

- 版本：0.2.0
- 日期：2026-12-19
- 变更：`openspec/changes/harden-and-deliver`

## 1. 范围

M8 完成以下交付内容：

- 生产启动安全加固：打包环境菜单清空、加载前 CSP 文件校验、导航/窗口/webview/权限拦截回归测试。
- 结构化日志：白名单字段、敏感键丢弃、异常脱敏、2 MB×3 轮转、启动与保存失败固定事件。
- Playwright + Electron 核心流程 E2E：创建、解锁、凭据 CRUD、搜索、锁定清理、加密导入导出。
- 500 条凭据 / 1,000 账号项性能基准；未达标且确认列表渲染瓶颈后引入窗口滚动虚拟化。
- 版本升级到 0.2.0，产出 Windows x64 NSIS 安装包与 Portable 免安装包，并生成 SHA-256 清单。

## 2. 环境

| 项目 | 值 |
| --- | --- |
| 操作系统 | Windows 11 x64 |
| CPU | 12 代 Intel Core i7 级别，20 线程 |
| 内存 | 32 GB |
| Node.js | v22.23.2 |
| Electron | 45.8.1 |
| Chromium | 156.0.8078.157 |

> 版本说明：上表为 0.2.0 交付时（2026-12-19）的实际环境。Electron 于 2026-12-21 升级至 45.8.2，项目于 2026-12-23 更名为 KeyNest。

## 3. 验证命令与结果

| 命令 | 结果 |
| --- | --- |
| `npm run verify` | 通过：typecheck、ESLint、Prettier、65 个测试文件 / 422 个测试、OpenSpec 10/10 |
| `npm run test:e2e` | 通过：4 个 Electron E2E 用例，约 11.9 s |
| `npm run benchmark` | 通过：3 轮中位数首页 327.9 ms、搜索 32.8 ms，均达标 |
| `npm run dist` | 通过：NSIS + Portable 双产物，未签名 |
| `npm run smoke:packaged` | 通过：解包产物欢迎页、创建密码库，临时 userData 隔离 |
| `npm run smoke:upgrade` | 通过：0.1.0 版本标记的旧格式夹具由 0.2.0 产物解锁 |

### E2E 覆盖

- `welcome.spec.ts`：启动、临时 userData、欢迎页。
- `vault-flow.spec.ts`：创建、关闭、重开、错误密码、正确解锁。
- `credentials.spec.ts`：创建、编辑、收藏、非秘密字段搜索、锁定清理、删除。
- `transfer.spec.ts`：加密导出、错误密码导入、正确密码导入恢复。

### 性能结果

数据集：500 条凭据、1,000 个账号项、7 个分类、5 个标签、1 张图片引用。完整报告见 `docs/PERFORMANCE.md` 与 `docs/benchmark-report.json`。

| 指标 | 虚拟化前（中位数） | 虚拟化后（中位数） | 目标 |
| --- | ---: | ---: | ---: |
| 首页首屏 | 2477.2 ms | 327.9 ms | ≤ 500 ms |
| 搜索 | 68.2 ms | 32.8 ms | ≤ 50 ms |

## 4. 产物

| 产物 | 大小 | SHA-256 |
| --- | ---: | --- |
| `dist/PasswordWorkbench-Setup-0.2.0.exe` | 122.6 MB | `faa6a7975b53ce5c5e2d96fae96a7a2f629440ba7ec3b337dabff0742df0f91b` |
| `dist/PasswordWorkbench-Portable-0.2.0.exe` | 109.1 MB | `401b0e233046dc81e6de4520c48dfa83244b34312aa5e24b64c0b13d8c5fd307` |

> 产物说明：以上产物名与 SHA-256 为 0.2.0 交付时（品牌重命名前）的实际产物。`electron-builder.yml` 现产出 `KeyNest-Setup-<version>.exe` 与 `KeyNest-Portable-<version>.exe`；更名后的产物需重新构建并更新哈希清单，本表不修改历史哈希。

机器可读清单：`docs/artifact-hashes.json`。

### asar 检查

- 包含：`out/**/*`、`resources/**/*`、`package.json` 与生产依赖。
- 不包含：项目 `src/`、项目测试夹具、`*.map`、`*.vault` 或任何凭据。
- 打包产物未签名；SmartScreen 可能提示“未知发布者”，需要选择“更多信息 → 仍要运行”。请用上表 SHA-256 核对下载/拷贝完整性。

### 安装包与便携版

- NSIS：Windows x64，可选安装目录，非一键安装。
- Portable：Windows x64 单文件，首次运行自解压。
- 安装版设置与日志写入 `%APPDATA%/password-workbench/`；便携版写入 `PORTABLE_EXECUTABLE_DIR/data/`。

## 5. 版本兼容

`smoke:upgrade` 用当前未改动的容器实现生成 `appVersion = 0.1.0`、`schemaVersion = 2` 的密码库夹具，再由 0.2.0 解包产物通过界面打开并解锁，确认：

- `.vault` 容器版本为 1、payload schemaVersion 为 2。
- 默认分类、保险库设置（自动锁定 15 分钟、剪贴板 30 秒）读取正常。
- 版本升级未改变容器格式、payload 字段或设置字段。

限制：仓库未保留 0.1.0 安装包二进制，因此未执行“真实 0.1.0 安装包创建 → 0.2.0 安装包打开”的跨二进制回归；M8 未修改 `crypto.ts`、`vault-file.ts`、`migrations/` 或 `settings` schema。

## 6. 安全与依赖说明

- 安全基线未放宽：`contextIsolation`、`sandbox`、`nodeIntegration: false`、`webSecurity`、CSP `connect-src 'none'`、导航/窗口/webview/权限拦截均保留。
- 日志与错误不记录密码、PIN、卡号、持卡人、备注、主密码、导出密码、用户名、完整 URL、图片内容或 payload 片段。
- `npm audit --omit=dev` 仍报告 3 个生产依赖漏洞：`react-router`（high）、`react-router-dom`（moderate，依赖 react-router）与 `zod`（high）。修复需要升级到 react-router 7 / zod 4 的破坏性主版本，超出 M8 范围；本次未执行 `npm audit fix --force`。应用使用 HashRouter 且导航目标来自内部固定路由，不接收外部重定向地址；zod 仅校验本地文件与 IPC 入参，风险面为本地恶意文件。建议在后续独立变更中评估主版本升级。
- 全部依赖审计（含开发依赖）报告 18 个漏洞（13 moderate、5 high），主要位于构建与测试工具链。

## 7. 未验证项与已知限制

- 未实际执行 NSIS 安装/卸载流程与 Portable 首次解压启动；仅验证 `dist/win-unpacked` 解包产物。
- 未做代码签名，SmartScreen 提示为预期行为。
- 应用图标仍为 Electron 默认图标，未在 M8 新增品牌图标资源。
- 未在 macOS/Linux 构建或验证。
- 性能数值依赖本机环境；其他设备以 `npm run benchmark` 结果为准。
- 深色主题与迁移模块仍为后续增量。

## 8. 结论

0.2.0 的加固、E2E、性能目标、双产物与旧格式兼容验证均已完成。默认验证门禁、E2E、基准、打包、解包产物冒烟和升级夹具验证全部通过；剩余风险为未签名安装包提示、未覆盖真实安装器交互，以及 3 个需要破坏性主版本升级的生产依赖漏洞。
