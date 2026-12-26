# KeyNest 2.0 · 测试与发行基线（阶段 0 只读审计）

- 审计日期：2026-12-24 · 基线：`main` @ `3568484`
- 基线命令：`npm run verify` → 退出码 0

## 1. 验证门禁

`scripts/verify.mjs` 顺序执行（任一步失败即退出）：

| 步骤 | 命令 | 本次结果 |
| --- | --- | --- |
| TypeScript 类型检查 | `npm run typecheck` | 通过 |
| ESLint | `npm run lint` | 通过（16.5s） |
| Prettier 格式检查 | `npm run format:check` | 通过（2.5s） |
| 单元测试 | `npm run test` | **73 文件 / 486 测试全通过**（38.9s） |
| OpenSpec 校验 | `npm run openspec:validate` | **16/16 通过** |

## 2. 测试资产

| 目录 | 内容 | 代表文件 |
| --- | --- | --- |
| `unit/framework/` | CSP/菜单/导航/权限/preload/IPC 契约/错误码/窗口图标 | `csp-security.test.ts`、`ipc-contract.test.ts`、`window-security.test.ts` |
| `unit/main/` | 加密/文件/会话/handler/preload/日志/备份/转移 | `crypto.test.ts`、`vault-file.test.ts`、`session.test.ts`、`logger-sanitize.test.ts` |
| `unit/renderer/` | 页面/组件/store/格式化/网格/主题 | `credential-detail.test.tsx`、`vault-store.test.ts`、`home-search.test.tsx` |
| `unit/shared/` | 序列化/schema/合并/搜索/网址/图片/分类/备份提醒 | `merge.test.ts`、`search.test.ts`、`url.test.ts` |
| `integration/` | 生命周期/凭据管理/旧格式兼容 | `vault-lifecycle.test.ts`、`legacy-vault-format.test.ts` |
| `e2e/` | Playwright + Electron 冒烟与性能基准 | `vault-flow.spec.ts`、`credentials.spec.ts`、`transfer.spec.ts`、`performance.spec.ts` |

### 2.1 加密测试基准

- 固定 salt/DEK 的字节级测试向量 + 随机往返（`crypto.test.ts:38-53`）。
- 篡改/损坏/版本/错误密码断言（`crypto.test.ts:137-208`）。
- 安全断言：容器与 Header 不含主密码/业务明文（`crypto.test.ts:90-91`）。

### 2.2 旧格式兼容

`legacy-vault-format.test.ts` 用当前容器代码生成 `appVersion = 0.1.0`、`schemaVersion = 2` 的夹具并解锁，确认容器版本 1、payload 结构不变。
> 限制：仓库未保留真实 0.1.0 安装包二进制，未执行“真实 0.1.0 安装包创建 → 0.2.0 打开”的跨二进制回归（`docs/M8-DELIVERY-REPORT.md` §5）。

### 2.3 E2E

- 用 Playwright 启动已构建的真实 Electron 应用，每次运行创建独立临时目录（`src/test/e2e/app-fixture.ts`）。
- 仅非打包构建且设置 `PW_E2E_USER_DATA_DIR` 时改写 `userData`，同模式跳过单实例锁；打包产物忽略该变量。
- 原生文件对话框通过 `electronApp.evaluate` 在主进程替换为队列替身（`src/test/e2e/helpers.ts`）。
- 覆盖：创建、关闭重开、错误/正确解锁、凭据 CRUD/收藏/搜索/删除、锁定清理、加密导入导出。
- 串行执行（`workers: 1`）。

### 2.4 性能基准

- 数据集：500 凭据 / 1,000 账号项 / 7 分类 / 5 标签 / 1 图片引用。
- 目标：首页首屏 ≤ 500 ms、搜索 ≤ 50 ms。
- 结果（虚拟化后中位数）：首页 327.9 ms、搜索 32.8 ms，均达标（`docs/PERFORMANCE.md`）。
- 机器可读输出：`docs/benchmark-report.json`。
- 基准不进入默认 `npm run verify`。

## 3. 构建与打包

| 项 | 现状 | 证据 |
| --- | --- | --- |
| 开发 | `electron-vite dev`（渲染端口 5273，strictPort） | `electron.vite.config.ts` |
| 构建 | `npm run build` = typecheck + electron-vite build | `package.json:15` |
| 安装包 | Windows x64 NSIS（可选目录、非一键） | `electron-builder.yml:18-32` |
| 便携版 | Windows x64 Portable | `electron-builder.yml:34-35` |
| asar 内容 | 仅 `out/**/*`、`resources/**/*`、`package.json`；排除 `src/`、测试、`*.map` | `electron-builder.yml:7-16` |
| 产物哈希 | `scripts/report-hashes.mjs` → `docs/artifact-hashes.json` + `dist/SHA256SUMS.txt` | `package.json:30` |
| 第三方许可证 | `scripts/report-licenses.mjs` → `docs/THIRD_PARTY_LICENSES.md` | `package.json:31` |
| 版本说明 | `scripts/release-notes.mjs` → `dist/RELEASE-NOTES.md` | `package.json:32` |
| 冒烟（解包产物） | `scripts/smoke-packaged.mjs`、`scripts/smoke-upgrade.mjs` | `package.json:33-34` |
| 冒烟（真实安装） | `scripts/smoke-install.mjs`：静默安装 → 覆盖升级 → 卸载，断言 vault/设置/备份保留、Native Messaging 注册表项清理 | `package.json:35` |
| 发布工作流 | `.github/workflows/release.yml`：`v*` tag → `windows-latest` → verify → dist → 校验和 → 创建 Release | `.github/workflows/release.yml` |
| 代码签名 | **未签名**（SmartScreen 提示为预期） | `docs/RELEASE-DELIVERY.md` §5 |

## 4. CI

`.github/workflows/ci.yml`：push(main)/PR → `npm ci` → `npm run verify` → `npm run build`。
Dependabot 配置：`.github/dependabot.yml`（存在两条远程依赖更新分支）。

## 5. 已知限制与未验证项

| 项 | 说明 |
| --- | --- |
| 平台 | 仅验证 Windows x64；未在 macOS/Linux 构建 |
| 签名 | 产物未签名 |
| 安装器 | 未实际执行 NSIS 安装/卸载与 Portable 首次解压 |
| 图标 | 应用图标为 Electron 默认（M8 报告）；现已有 `resources/icon.png` 与 `src/renderer/src/assets/icon.png` |
| 深色主题 | 未实现（当前仅浅色） |
| 迁移模块 | 空壳，未实现 |
| 生产依赖漏洞 | 3 个（见 `GAP_AND_RISK_REGISTER.md` R3） |

## 6. 2.0 测试要求（据 `AGENTS.md` §4 与 `06` §3）

- 新增/修改核心模块行覆盖 ≥ 80%；crypto/merge/migration 关键分支全覆盖。
- 修复 bug 必须附带回归测试。
- 安全断言：导出的 `.vault`、备份、临时文件、日志中不得出现密码/PIN/卡号明文。
- 边界值：PIN `001234` 往返保持六位；空 URL；`javascript:` 等非法协议；超限图片；同名不同类型不自动合并；锁定后无数据残留。
- 扩展阶段必须 headed browser 验收。