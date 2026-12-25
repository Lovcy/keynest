# KeyNest 2.0 · 当前架构基线（阶段 0 只读审计）

- 审计日期：2026-12-24
- 审计基线：分支 `main` @ `3568484`（`init: 钥匣 KeyNest 初始提交`）
- 工作区：仅 `docs/product-v2/` 未跟踪；无其他改动
- 审计方式：只读。未修改业务代码、依赖、加密参数、vault 文件或既有配置
- 基线命令：`npm run verify` 退出码 0（typecheck + ESLint + Prettier + Vitest 73 文件/486 测试 + OpenSpec 16/16）
- 上游依据：`REQUIREMENTS.md` v0.2、`TECHNICAL_DESIGN.md` 文末「v0.2 需求修订」、`AGENTS.md`、`docs/ARCHITECTURE.md`、`docs/product-v2/keynest2/01-仓库审计.md`

> 本文只描述**源码事实**。方案文档中的技术栈/算法名不作为证据；每条结论均给出文件路径与符号。

## 1. 技术栈（源码确认）

| 类别 | 选型 | 证据 |
| --- | --- | --- |
| 桌面运行时 | Electron `^45.8.2` | `package.json:53` |
| 语言 | TypeScript `^5.9.3`（strict） | `package.json:61`、`tsconfig.*.json` |
| UI | React `^18.3.1` + Ant Design `^5.29.3` + `@ant-design/icons` `^5.6.1` | `package.json:33-37` |
| 状态 | Zustand `^5.1.0` | `package.json:40` |
| 路由 | react-router-dom `^6.30.6`（HashRouter） | `package.json:38`、`src/renderer/src/App.tsx:32` |
| 校验 | zod `^3.25.76` | `package.json:39`、`src/shared/schemas/*` |
| 虚拟滚动 | `@tanstack/react-virtual` `^3.15.4` | `package.json:34`、`src/renderer/src/routes/HomePage.tsx:10` |
| 构建 | electron-vite `^6.0.0` + Vite `^8.4.4` | `electron.vite.config.ts` |
| 打包 | electron-builder `^26.18.0` | `electron-builder.yml` |
| 测试 | Vitest `^5.1.2` + Testing Library + Playwright `^1.66.1` | `vitest.config.mts`、`playwright.config.ts` |
| 加密 | Node 官方 `crypto`（scrypt / AES-256-GCM / randomBytes / randomUUID / timingSafeEqual / createHash） | `src/main/services/crypto.ts:1`、`src/main/services/clipboard.ts:1` |
| 运行时 | Node `>=22`（`.nvmrc` = 22） | `.nvmrc`、`package.json:9-11` |

**结论**：真实技术栈与 `docs/product-v2/keynest2/` 方案假设一致，**无需强制迁移**。

## 2. 目录结构（源码确认）

```text
src/
├─ main/                        主进程（Node）
│  ├─ index.ts                  应用生命周期、单实例锁、服务装配
│  ├─ window.ts                 BrowserWindow 创建与加载
│  ├─ window-options.ts         WebPreferences 安全基线（可单测）
│  ├─ security.ts               导航/窗口/webview/权限拦截、CSP 文件校验、菜单清空
│  ├─ ipc/
│  │  ├─ index.ts               IPC 注册、Result 包裹、事件广播、bootstrap
│  │  ├─ handlers.ts            vault 生命周期 handler + zod 校验 + 路径授权
│  │  ├─ settings-handlers.ts   应用设置读取/更新/移除最近
│  │  ├─ transfer-handlers.ts   导出/解密导入/安全备份/改密 handler
│  │  └─ actions.ts             复制/清空剪贴板/打开网址 handler
│  └─ services/
│     ├─ crypto.ts              容器格式、KDF、AEAD、AAD、加解密
│     ├─ vault-file.ts          文件读写、原子写入、快照、rekey
│     ├─ session.ts             会话状态机、自动锁定、保存串行链
│     ├─ transfer.ts            导出/解密导入业务
│     ├─ backups.ts             pre-import/pre-rekey/.bak 备份
│     ├─ paths.ts               路径授权、扩展名、默认目录
│     ├─ power-monitor.ts       休眠/锁屏锁定
│     ├─ payload-integrity.ts   payload 一致性 + 图片内容校验
│     ├─ settings.ts            settings.json 读写/容错/原子保存
│     ├─ clipboard.ts           剪贴板哈希清除
│     ├─ logger.ts              结构化脱敏日志 + 轮转
│     └─ errors.ts              VaultError（错误码载体）
├─ preload/
│  ├─ index.ts                  contextBridge 暴露 window.workbench
│  └─ index.d.ts                Window 类型声明
├─ renderer/
│  ├─ index.html                CSP meta 与入口
│  └─ src/
│     ├─ main.tsx / App.tsx     HashRouter 路由表 + ConfigProvider
│     ├─ routes/                Welcome/CreateVault/OpenVault/Locked/Home/CredentialDetail/Settings/EntryRedirect
│     ├─ components/            SessionBridge、ClipboardNotifier、credentials/、transfer/、layout/、ui/
│     ├─ stores/                session / vault / ui / settings
│     ├─ services/              image-assets（图片读取与哈希）
│     ├─ lib/                   format / grid / action-feedback
│     ├─ hooks/                 use-credential-actions
│     ├─ theme/                 tokens（Warm Minimalism）
│     └─ styles/                global.css
├─ shared/                      纯类型/常量/纯函数/zod schema/迁移
│  ├─ types/                    common / ipc / settings / vault
│  ├─ schemas/                  vault / settings / transfer / actions
│  ├─ migrations/index.ts       版本迁移（**空壳**，仅 export {}）
│  ├─ canonical-json.ts         稳定序列化（AAD/payload 字节）
│  ├─ credentials.ts            凭据类型/字段白名单/摘要/排序
│  ├─ search.ts                 搜索索引与筛选（纯函数）
│  ├─ merge.ts                  导入冲突判定/覆盖/合并（纯函数）
│  ├─ url.ts                    可选网址规范化与冲突键
│  ├─ images.ts                 图片识别/体积限制/SVG 黑名单
│  ├─ payload-integrity.ts      引用/唯一性/默认项/图片校验
│  ├─ taxonomy.ts               分类/标签规范化与判重
│  ├─ backup-reminder.ts        备份状态与提醒规则
│  ├─ credential-actions.ts     复制字段/打开网址/快捷登录判定
│  ├─ constants.ts              非敏感默认常量
│  ├─ error-codes.ts            错误码与固定文案
│  └─ ipc-channels.ts           通道常量
└─ test/
   ├─ unit/{framework,main,renderer,shared}/
   ├─ integration/              vault-lifecycle / credential-management / legacy-vault-format
   └─ e2e/                      Playwright + Electron 冒烟与性能基准
```

## 3. 分层与信任边界

```text
Renderer (Chromium, sandbox)
  React 页面 / 组件 / Zustand / 搜索与展示
        │ 仅通过 window.workbench（preload 白名单）
Preload (contextBridge)
  窄接口、通道常量、事件订阅；无业务逻辑、无密钥
        │ IPC invoke / event
Main (Node.js)
  密钥生命周期、加解密、文件读写、原子保存、剪贴板、对话框、设置、日志
        │ fs / OS API
本地磁盘：*.vault、settings.json、logs/
```

硬性规则（源码确认）：

- 渲染进程不访问 Node/`fs`/任意路径/网络；系统能力全部经 IPC（`src/preload/index.ts`、`src/shared/types/ipc.ts:148-192`）。
- 主进程是唯一持有 KEK/DEK 与明文文件操作能力的层（`src/main/services/session.ts:78-80`）。
- `src/shared/` 只放纯类型/常量/纯函数；不引入 Electron 或 Node `fs`。
- 跨层数据一律 `Result<T>`；错误码来自 `src/shared/error-codes.ts`（`src/main/ipc/index.ts:28-61`）。

## 4. 进程模型与安全基线

| 项 | 实现 | 证据 |
| --- | --- | --- |
| 单实例锁 | `app.requestSingleInstanceLock()`（E2E 临时目录模式跳过） | `src/main/index.ts:29-39` |
| WebPreferences | `contextIsolation:true`、`sandbox:true`、`nodeIntegration:false`、`nodeIntegrationInWorker:false`、`webSecurity:true`、`allowRunningInsecureContent:false` | `src/main/window-options.ts:5-20` |
| 导航/窗口/webview/权限拦截 | `setWindowOpenHandler` deny、`will-navigate`/`will-redirect`/`will-attach-webview` preventDefault、权限请求一律 false | `src/main/security.ts:86-98` |
| CSP 文件校验（打包环境） | 加载前校验 `out/renderer/index.html` 的 CSP meta；失败记录 `security.csp.invalid` 并退出 | `src/main/security.ts:49-81`、`src/main/index.ts:53-62` |
| 应用菜单 | 打包环境 `setApplicationMenu(null)` | `src/main/security.ts:71-73` |
| 窗口 | 1280×800，minWidth 960，minHeight 720，`autoHideMenuBar` | `src/main/window.ts:6-16` |

## 5. IPC 契约

- 通道命名 `domain:action`，常量集中在 `src/shared/ipc-channels.ts`（24 个通道 + 4 个事件）。
- 返回值统一 `Result<T>`；`VaultError` 映射为设计错误码，其余异常转 `E_INTERNAL`（`src/main/ipc/index.ts:42-61`）。
- 入参由业务 handler 用 zod 二次校验（`src/main/ipc/handlers.ts:21-25`）。
- 文件路径只接受对话框、最近列表或当前会话来源（`src/main/ipc/handlers.ts:27-31,53-54`、`src/main/services/paths.ts`）。
- 新增通道须同步 5 处：`ipc-channels.ts`、`types/ipc.ts`、`preload/index.ts`、主进程 handler、契约测试（`src/test/unit/framework/ipc-contract.test.ts`）。

通道清单（`src/shared/ipc-channels.ts`）：

```text
app:bootstrap
dialog:pick-vault | pick-new-vault-path | pick-import-file | pick-export-path
vault:create | open | unlock | get-session | save | lock | change-password
     | export | decrypt-import | create-safety-backup | close
clipboard:copy | clear
shell:open-url
settings:get | update | forget-recent
session:touch
事件：vault:locked | vault:lock-pending | vault:save-error | clipboard:cleared
```

## 6. 数据模型

- 容器：`containerVersion = 1`（`src/main/services/crypto.ts:10`）。
- payload：`schemaVersion = 2`（`src/shared/types/vault.ts:3`）。
- `VaultPayload = { schemaVersion, vault, categories, tags, images, credentials }`（`src/shared/types/vault.ts:76-83`）。
- `Credential` 含 `type`（六类）、可空 `url`、`typeFields`、`items[]`、`favorite/pinned/lastUsedAt`（`src/shared/types/vault.ts:57-73`）。
- `CredentialItem` 含 `username/password/notes/isDefault`，密码/PIN 按原始字符串保存（`src/shared/types/vault.ts:46-55`）。
- 图片以 SHA-256 内容寻址，`images: Record<sha256, ImageAsset>`（`src/shared/types/vault.ts:37-44`）。
- 应用设置（非敏感）存 `settings.json`：主题、启动打开、`lastVaultPath`、最近 5 条、备份提醒开关（`src/main/services/settings.ts:17-26`、`src/shared/types/settings.ts`）。

## 7. 关键运行时链路

完整调用链、加密实现证据见同目录 `CRYPTO_AND_VAULT_AUDIT.md`。摘要：

- **创建**：`vault:create` → `SessionService.create` → `createVaultFile` → `createVaultContainer` → `writeFileAtomic`。
- **解锁**：`vault:unlock` → `SessionService.unlock` → `unlockVaultFile` → `unlockVaultContainer`（scrypt → 解包 DEK → 解密 payload → gunzip → schema 校验）。
- **保存**：渲染层 500ms 防抖 → `vault:save` → `SessionService.save`（串行链）→ `saveVaultFile` → `sealPayload`（新 nonce）→ `writeFileAtomic`。
- **锁定**：`SessionService.performLock` → `clearSensitive`（`dek.fill(0)`）→ 广播 `vault:locked` → 清剪贴板 + 所有窗口 `webContents.reload()`。
- **改密**：验旧密码 + `timingSafeEqual` 比对 DEK → `pre-rekey` 备份 → `rekeyVaultFile`（复用 DEK，新 salt/KEK）→ 延迟锁定。
- **导出/导入**：导出用新随机 DEK+salt 重新加密；导入解密校验后经 `merge.ts` 判定冲突，先 `pre-import` 备份再保存。

## 8. 构建、测试与打包

| 项 | 现状 | 证据 |
| --- | --- | --- |
| 验证门禁 | `scripts/verify.mjs`：typecheck → lint → format:check → test → openspec:validate | `scripts/verify.mjs` |
| 单元/集成 | 73 文件 / 486 测试全通过 | `npm run verify` |
| E2E | 4 用例（welcome/vault-flow/credentials/transfer）+ 性能基准 | `src/test/e2e/*`、`docs/E2E.md` |
| 性能 | 500 凭据/1000 账号项，首页 ≤500ms、搜索 ≤50ms（已达标） | `docs/PERFORMANCE.md` |
| 打包 | Windows x64 NSIS + Portable，**未签名**；asar 不含 `src/`/测试 | `electron-builder.yml` |
| 分发 | GitHub Releases（`Lovcy/keynest`），历史版本长期保留；手动下载安装，无自动更新 | `docs/product-v2/keynest2/05-发行与UI.md` §1 |
| CI | push/PR → `npm run verify` + `npm run build` | `.github/workflows/ci.yml` |

详见同目录 `TEST_AND_RELEASE_BASELINE.md`。

## 9. 与 2.0 目标架构的映射

| 2.0 目标层（`03-架构与安全.md`） | 现状 | 判定 |
| --- | --- | --- |
| UI 层 | React 页面/组件/Zustand 已存在 | 复用 |
| 应用服务层（Credential/PasswordGenerator/PasswordHistory/Trash/SecurityAudit/Backup/ImportExport/BrowserIntegration/Update） | 仅 Credential/Backup(部分)/ImportExport(部分) 存在 | 复用 + 新增 |
| 安全核心 | `crypto.ts` + `vault-file.ts` 已存在 | 复用（冻结参数） |
| 存储层（VaultRepository/BackupRepository/MigrationRunner/AtomicFileWriter/FileLock） | `vault-file.ts`/`backups.ts`/`writeFileAtomic` 存在；MigrationRunner 空壳；无 FileLock | 修改 + 新增 |
| 桌面桥接（NativeHost/MessageSchema/OriginAllowlist/…） | 不存在 | 新增 |

## 10. 停止条件核对（`01-仓库审计.md`）

| 停止条件 | 结果 |
| --- | --- |
| 无法确认 vault 格式/解锁密钥链/加密实现 | 未触发（均已定位，见 `CRYPTO_AND_VAULT_AUDIT.md`） |
| 旧 vault 无法备份或无法建立测试样本 | 未触发（`legacy-vault-format.test.ts` 可生成 0.1.0 夹具） |
| 工作区有不明用户改动 | 未触发（仅 `docs/product-v2/` 未跟踪，为用户方案文档） |
| 测试无法运行且无替代方案 | 未触发（`npm run verify` 全绿） |

**结论**：阶段 0 审计通过，可进入阶段 1 提案（须用户批准）。