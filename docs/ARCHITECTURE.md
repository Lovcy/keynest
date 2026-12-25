# 钥匣 · KeyNest · 框架与架构说明

> 本文只描述工程骨架与分层约束，不包含业务规则实现。业务规则以
> `REQUIREMENTS.md` v0.2 和 `TECHNICAL_DESIGN.md`（尤其文末 “v0.2 需求修订” 节）为准。

## 1. 技术栈

| 类别 | 选型 |
| --- | --- |
| 桌面运行时 | Electron（Windows 10/11 x64 优先） |
| 语言 | TypeScript（strict） |
| UI | React 18 + Ant Design 5 + @ant-design/icons |
| 状态 | Zustand |
| 路由 | react-router-dom（HashRouter） |
| 校验 | zod（主进程与共享 schema） |
| 构建 | electron-vite + electron-builder |
| 测试 | Vitest（单元/集成）+ Testing Library（组件）+ Playwright（E2E / 性能基准） |
| 加密 | Node 官方 `crypto`（scrypt / AES-256-GCM），禁止第三方密码学库 |

## 2. 分层与信任边界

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

硬性规则：

- 渲染进程不得访问 Node、`fs`、任意路径或网络；所有系统能力经 IPC。
- 主进程是唯一持有 KEK / DEK 与明文文件操作能力的层。
- `src/shared/` 只放纯类型、常量与纯函数模块；不得引入 Electron 或 Node 文件系统。
- 跨层数据一律使用 `Result<T>` 包裹，错误码来自 `src/shared/error-codes.ts`。

## 3. 目录结构

```text
src/
├─ main/
│  ├─ index.ts              应用生命周期、单实例锁
│  ├─ window.ts             BrowserWindow 创建与加载
│  ├─ window-options.ts     WebPreferences 安全基线（可单测）
│  ├─ security.ts           导航/窗口/webview/权限拦截
│  ├─ ipc/index.ts          IPC 注册、事件广播与统一错误包裹、bootstrap
│  ├─ ipc/handlers.ts       zod 校验、路径授权与会话 handler
│  ├─ ipc/settings-handlers.ts 应用设置读取、更新与最近密码库移除
│  ├─ ipc/transfer-handlers.ts 导出、解密导入、导入前备份与改密 handler
│  ├─ ipc/backup-handlers.ts 备份列表、生成、验证与恢复 handler
│  ├─ native-host/          Native Messaging host 入口（stdio 管道判定、帧转发、管道客户端）
│  └─ services/             crypto / vault-file / session / transfer / backups / auto-backup /
│                           browser-bridge / bridge-server / native-manifest /
│                           paths / power-monitor / payload-integrity / settings / clipboard / logger /
│                           file-lock（跨进程写入锁）
├─ preload/
│  ├─ index.ts              contextBridge 暴露 window.workbench
│  └─ index.d.ts            Window 类型声明
├─ renderer/
│  ├─ index.html            CSP 与入口
│  └─ src/
│     ├─ main.tsx / App.tsx HashRouter 路由表
│     ├─ routes/            欢迎、创建、打开、工作台、凭据详情、安全中心、回收站、备份中心、锁定、设置
│     ├─ components/        SessionBridge、占位组件、credentials/ 凭据组件（含密码生成器面板）、
│     │                     transfer/ 导入导出对话框
│     ├─ services/          image-assets 图片读取与哈希
│     ├─ stores/            session / vault / ui / settings 状态
│     └─ styles/
├─ shared/
│  ├─ types/                领域类型、IPC 契约、设置、备份中心与桥接类型
│  ├─ error-codes.ts        错误码与固定用户文案
│  ├─ ipc-channels.ts       通道常量
│  ├─ constants.ts          非敏感默认常量
│  ├─ canonical-json.ts     稳定序列化（已实现）
│  ├─ backup-reminder.ts    备份状态与首页提醒规则（纯函数）
│  ├─ credentials.ts        凭据类型、字段白名单、默认项与摘要规则
│  ├─ images.ts             图片内容识别、体积限制与 SVG 黑名单
│  ├─ payload-integrity.ts  引用/唯一性/默认项校验与未引用图片清理
│  ├─ taxonomy.ts           分类/标签名称规范化与判重
│  ├─ url.ts                可选网址规范化与摘要
│  ├─ search.ts            搜索索引、关键词匹配、筛选与结果排序（纯函数）
│  ├─ merge.ts             导入冲突判定、覆盖与合并（纯函数）
│  ├─ password-generator.ts 密码生成器纯函数（字符集、长度、排除易混淆字符，随机源注入）
│  ├─ security-audit.ts     本地安全检测纯函数（弱密码/重复/长期未更新/资料不完整）
│  ├─ password-history.ts   密码历史纯函数（追加/恢复/上限/记录判定，随机 id 注入）
│  ├─ site-matching.ts      站点来源解析与凭据网址精确匹配（scheme/host/port、IDN）
│  ├─ bridge-protocol.ts    桥接帧编解码（4 字节小端长度 + UTF-8 JSON，纯 Uint8Array）
│  ├─ import/csv.ts         CSV 词法解析（RFC 4180 子集，纯函数）
│  ├─ import/external-import.ts 第三方 CSV 列名映射、逐行规范化、失败报告与 payload 构建（纯函数）
│  ├─ schemas/vault.ts      入参与 payload zod schema（已实现）
│  ├─ schemas/settings.ts   应用设置读取、局部更新与移除最近记录 schema
│  ├─ schemas/transfer.ts   导出、解密导入与改密入参 zod schema
│  ├─ schemas/generator.ts  密码生成选项 zod schema
│  ├─ schemas/backup.ts     备份验证/恢复入参 zod schema
│  ├─ schemas/bridge.ts     桥接请求信封与消息 payload zod schema
│  └─ migrations/           版本迁移框架（注册表 + 逐级迁移 + 最终校验，纯函数；内置 2→3、3→4）
├─ test/
│  ├─ unit/framework/       框架契约单元测试
│  ├─ unit/shared/          序列化、schema 与迁移测试
│  ├─ unit/main/            加密、文件、会话、文件锁、handler、preload 测试
│  ├─ unit/renderer/        页面与会话桥组件测试
│  ├─ integration/          创建→保存→重开→解锁→锁定、迁移写回集成测试
│  └─ e2e/                  Playwright 核心流程冒烟与 500 条凭据性能基准
├─ playwright.config.ts      E2E 配置（排除性能基准）
├─ playwright.benchmark.config.ts  性能基准专用配置
└─ ...
scripts/verify.mjs          增量验证总入口
scripts/report-hashes.mjs   发行产物 SHA-256 清单
```

## 4. 关键运行时链路（设计目标）

**保存**：Renderer 更新内存 payload（revision + 1）→ 500ms 防抖 → `vault:save` →
Main zod 校验 → 引用/唯一性/默认项校验 → 图片哈希与体积校验 → canonical JSON →
gzip → AES-256-GCM(DEK) → 获取跨进程写入锁 → 临时文件 → fsync → rename → 释放锁。
校验失败返回 `E_INVALID_PAYLOAD`，不写盘；锁被其他进程占用返回 `E_FILE_LOCKED`，不写盘、不改内存。

**解锁**：用户输入主密码 → `vault:unlock` → Main 获取会话级写入锁 → 派生 KEK → 解包 DEK →
解密 payload → 读取 `schemaVersion` → 逐级迁移 → 严格校验 → 若发生迁移则先建 `pre-migration`
备份再以当前 DEK 原子写回 → 返回 payload 与迁移元数据 → Renderer 进入工作台。

**锁定**：Main 广播 `vault:locked` → Renderer 清空 store → Main 调用
`webContents.reload()` 丢弃明文堆内存 → Main 清零 DEK/KEK、清理本应用写入的剪贴板内容。
重载后仍处于锁定态的路由统一回到 `/locked`（`/open` 除外，保留首次打开解锁流程）。

**搜索与最近使用**：Renderer 仅在已解锁会话的内存中从 payload 构建索引，字段白名单排除
密码、PIN、卡号、持卡人和主密码；搜索词与筛选条件只存于 `ui-store`，不写密码库、URL 或
浏览器存储，锁定或引导到非解锁状态时重置。搜索、筛选与排序由 `src/shared/search.ts`
纯函数完成；打开凭据详情时只更新该凭据 `lastUsedAt`，通过既有防抖保存链路写回。

**复制与快捷操作**：入口由 `src/shared/credential-actions.ts` 决定：非空字段才显示复制，
完整卡号只在详情，首页卡片过滤 `card-number`；快捷登录要求有效网址与非空用户名。
`clipboard:copy` 与 `shell:open-url` 在主进程再次 zod 校验并拒绝锁定状态，复制时长取当前
会话的 `clipboardClearSeconds`。主进程 `ClipboardService` 只在内存中保留最近写入值的
SHA-256 与复制类型；到期、锁定、关闭或退出时重新读取剪贴板，仅当哈希仍匹配才清空，
用户已复制其他内容时保留。清除结果经 `clipboard:cleared { kind, cleared }` 广播并显示
固定提示；复制、打开网站与快捷登录完整成功后才更新 `lastUsedAt`。

**密码生成**：凭据表单密码/PIN 输入框的「生成」打开 `PasswordGeneratorPanel` → 面板调用
`password.generate` → Main 校验解锁状态与生成选项 zod schema → `src/shared/password-generator.ts`
纯函数用主进程注入的 `crypto.randomInt` 生成（先为每个选中字符集各取一个字符，再从合并字符池
补齐长度，最后 Fisher–Yates 打乱）→ 返回明文结果。面板以明文展示、可重新生成、可复制（复用
`clipboard:copy` 的自动清除链路）、可「填入」表单草稿；覆盖非空密码框前二次确认。生成器
不写库、不自动保存、不落日志；面板关闭或会话锁定时卸载内容并清空结果。生成选项为会话内状态，
不写入 `settings.json`。

**安全检测**：侧边栏「安全中心」进入 `/vault/security` → `SecurityAuditPage` 用 `useMemo` 对当前
payload 调 `src/shared/security-audit.ts` 的 `auditPayload(payload, Date.now())` 纯函数 → 返回
`SecurityRisk[]` 与分类计数 → 页面按风险类型分组展示，行虚拟化后逐条渲染，点击跳转到对应
凭据详情。四项规则：弱密码（长度 <12 或纯数字或纯字母）、重复密码（跨账号项分组计数）、
长期未更新（`item.updatedAt` ≥ 180 天）、资料不完整（无账号项/缺用户名/空密码）。检测完全
本地：不发起网络请求、不写日志、不持久化结果、不计算评分或风险等级；银行卡 PIN 只做空值
判定，不参与弱密码/重复/长期未更新；空密码只计入资料不完整，避免重复计数；缺少网址不判为
风险（v0.2 规定网址可空合法）。

**回收站**：侧边栏「回收站」进入 `/vault/trash` → `TrashPage` 读取 `payload.trash`，按
`deletedAt` 倒序展示凭据名称、删除时间与账号项数量。删除凭据（`vault-store.deleteCredential`）
把整条凭据搬到 `trash` 头部而不是移除；`restoreTrashEntry` 恢复时同 id 已存在则生成新 id、
原分类已删除置未分类、原标签已删除忽略；`purgeTrashEntry` / `emptyTrash` 永久删除。
`pruneUnusedImages` 的图片引用扫描同时纳入 `trash[].credential`，因此回收站中的图片不会被
提前清理，只有永久删除后才参与清理。回收站最多 5000 条，满时删除返回 `false` 并提示先清理；
默认不自动清理。回收站内容不进入首页、搜索、最近使用、安全检测、导出与导入。

**导出**：Renderer 经 `dialog:pick-export-path` 取得授权目标 → `vault:export` → Main 校验
解锁状态、路径授权、目标不等于当前文件、`passwordMode` 与密码长度 → 剥离 `trash` 后使用新随机
DEK 与 salt 调 `createVaultContainer` 重新加密 payload → `writeFileAtomic` 写入，新 DEK 用后
清零；成功后 Renderer 更新 `lastExportedAt` 并走既有防抖保存。失败不写文件、不改状态。

**导入**：`dialog:pick-import-file` 授权路径 → `vault:decrypt-import` → Main 解密容器、
校验 payload 完整性与版本、剥离 `trash` 后返回非敏感统计并清零导入 DEK。Renderer 用 `merge.ts` 纯函数
判定网站/账号冲突并在内存中生成覆盖或合并后的 payload；确认后先调
`vault:create-safety-backup` 创建 `pre-import` 备份，备份失败即中止，再由 `vault:save`
原子写入。覆盖保留当前 `vault.id`、`createdAt`、`settings` 与主密码；合并按规范化 URL、
账号名、分类/标签名称与图片哈希复用或新建，`vaultId` 相同仅允许覆盖。

**第三方 CSV 导入**：`dialog:pick-external-import-file` 授权 `.csv` 路径 → `vault:parse-external-import`
→ Main 用 `fs.stat` 先校验大小上限（16 MiB）、读文件、调用 `src/shared/import/` 纯函数解析，
返回规范化凭据、统计与失败行清单。解析层按列名映射（`url`/`username`/`password` 必填，未知列忽略），
逐行失败只记录行号与固定原因，不中止其余行。Renderer 用同一套 `merge.ts` 判定冲突并合并，
但只提供合并策略、冲突默认「保留当前」；失败行仅在导入对话框内展示，关闭即丢弃。
解析过程不写临时文件、不联网、不落日志。详见 `docs/IMPORT_CENTER.md`。

**备份与改密**：`backups.ts` 生成 `pre-import`/`pre-rekey`/`pre-migration`/`pre-restore` 备份并各保留
最近 3 份；解锁或创建成功后每会话最多刷新一次 `<vault>.bak`，失败不阻止解锁。`vault:change-password`
由 Main 验证旧密码与会话 DEK（`timingSafeEqual`）→ 创建 `pre-rekey` 备份 → 复用当前 DEK 以
新 salt/KEK 重写容器并原子写入（改密验证走 `migrate: false` 只读路径，不产生迁移写盘）；
成功后当前会话保持解锁，旧密码立即失效。

**备份中心**：侧边栏「备份中心」进入 `/vault/backup` → `BackupPage` 调 `backup:list` 读取当前
密码库同目录的 `<库名>.backup-<yyyyMMddHHmmssSSS>.vault` 列表（按时间倒序，最多保留 5 份，
`createBackup` 生成后按文件名排序删除最旧的超出部分）。「立即备份」调 `backup:create`，
复制当前 `.vault` 原始加密字节，不解密、不改写、不写回 payload，因此不会触发保存或自动备份。
「验证」弹窗输入主密码 → `backup:verify` → `assertBackupPath` 校验路径属于当前会话密码库目录且
匹配备份命名 → `unlockVaultFile(path, password, undefined, { migrate: false })` 复用容器解析、
AEAD 认证与 `vaultPayloadSchema` 校验，返回 `{ createdAt, stats }` 并清零 DEK；失败原样返回
`E_BAD_PASSWORD_OR_CORRUPT` / `E_UNSUPPORTED_VERSION` / `E_FILE_CORRUPT`。「恢复」分两步：
先验证（同 `backup:verify`）展示目标密码库、备份时间与内容统计，二次确认后调 `backup:restore`
→ 再次验证 → 创建 `pre-restore` 安全备份 → 读取备份字节 → `writeFileAtomic` 原子替换当前密码库
→ `session.reloadAfterRestore(password)` 重新解锁并 `applyUnlocked`；重新解锁失败时把 `pre-restore`
备份原子写回，保证原库可用。恢复成功后 Renderer 用返回的 payload 调 `applyImportedPayload` 刷新
界面，避免用旧数据覆盖已恢复的文件。自动备份由主进程 `AutoBackupScheduler` 承担：`vault:save`
成功后以 5 分钟防抖调度，触发时若 `autoBackupEnabled` 开启、会话仍解锁且路径未变则生成一份备份；
锁定、关闭或退出时取消定时器。备份中心不展示凭据内容，只展示时间、大小与校验状态；
备份文件本身仍是加密容器，永久删除凭据不会清理历史备份。

**浏览器桥接**：Chrome/Edge 扩展经 Native Messaging 连接 host，host 是主程序可执行文件在
「stdin/stdout 均为管道」时进入的 stdio 模式（`src/main/native-host/`），不申请单实例锁、不创建窗口。
host 读取 `<userData>/bridge.json` 中的随机命名管道名，与主实例的 `BridgeServer` 用同一套
4 字节小端长度 + UTF-8 JSON 帧通信（长度字段按 Chrome 的本地字节序解析）；主实例未运行或管道断开时 host 返回 `E_APP_NOT_RUNNING` 并退出。
主实例侧 `browser-bridge.ts` 做信封/版本/类型校验、每秒 30 条限流与锁定门禁，只返回最小字段：
`GET_MATCHES` 返回凭据 id、名称、类型、默认账号项用户名与账号项数量，`GET_FILL_DATA` 返回用户名与密码；
不返回整个 payload、文件路径、备注或密码历史。站点匹配由 `src/shared/site-matching.ts` 纯函数完成：
scheme 相等 + hostname 精确相等 + 有效端口相等，IDN 由全局 `URL` 转 ASCII，不使用 `endsWith`、不做子域继承。
host 与主实例都不写日志、不落盘、不发起网络请求；`bridge.json` 只含随机管道名与协议版本。
安装/升级时应用按当前安装位置生成 `<userData>/bridge/com.keynest.app.bridge.json` 并注册
Chrome 与 Edge 的 `NativeMessagingHosts` 注册表项；卸载时 NSIS 的 `customUnInit` 只删注册表项，
保留 vault、设置与备份。阶段 4 只实现只读查询，写操作与扩展本体留到阶段 5。

**迁移框架与版本策略**：payload 内的 `schemaVersion` 是唯一迁移判据（目标版本常量
`VAULT_TARGET_SCHEMA_VERSION`），容器头不携带 payload 版本。`src/shared/migrations/` 提供迁移注册表与
`migrateAndValidatePayload` 纯函数：版本检测**先于**严格校验，缺失版本 → `E_FILE_CORRUPT`，
高于目标 → `E_UNSUPPORTED_VERSION`，逐级执行已注册迁移并做非进展保护，最后统一走
`vaultPayloadSchema` 校验。迁移只作用于数据，不触碰 KDF/AEAD/密钥层级/AAD/nonce/容器布局。
迁移结果以 `{ performed, fromVersion, toVersion }` 随 `UnlockResult` 返回；写回前先建
`pre-migration` 加密备份，备份失败即中止，原文件不变。只读路径（改密验证、导出、导入解密）
传 `migrate: false`，不产生写盘副作用。

**密码历史**：`CredentialItem.passwordHistory` 内嵌在加密 payload 中，每项最多 10 条，
按替换时间倒序，`[0]` 最新。规则集中在 `src/shared/password-history.ts` 纯函数
（`appendPasswordHistory` / `restorePasswordHistory` / `shouldRecordPasswordHistory`），
随机 id 由调用方注入，`src/shared/` 不依赖 Node。三条记录路径行为一致：表单保存
（`vault-store.updateCredential` 对比旧 payload 同 id 账号项）、导入覆盖
（`merge.ts` 的 `use-import` 分支）、历史恢复（`vault-store.restoreItemPassword`）。
银行卡 PIN 不记录历史，空旧值与新旧相同也不记录。历史随账号项存储：删除账号项时随之消失；
删除凭据时整条凭据（含历史）进入回收站，恢复后历史仍在，只有从回收站永久删除才真正消失。

**跨进程写入锁**：`file-lock.ts` 以 `<vault>.lock` 独占创建（`wx`）实现跨进程互斥，锁内容含
`{ pid, createdAt }`；PID 已不存在或锁文件超过 10 分钟未更新视为陈旧锁，删除后重试一次；
占用中返回 `E_FILE_LOCKED`。会话在解锁/创建成功后持有锁直到 `lock`/`close`/`dispose`（含退出），
写入路径（保存、改密、迁移写回、创建）在 `writeFileAtomic` 内按引用计数可重入获取，避免自锁。
`E_FILE_LOCKED`（被占用）与 `E_FILE_MODIFIED`（内容被改动）是两种独立错误，分别提示。
锁与外部修改检测并存，互不替代。

**应用设置与最近密码库**：`SettingsService` 只保存非敏感字段（主题、启动打开开关、
`lastVaultPath`、最多 5 条最近密码库路径、备份提醒开关）。安装版写入
`<userData>/settings.json`，便携版写入 `<PORTABLE_EXECUTABLE_DIR>/data/settings.json`；
读取时逐字段容错并丢弃未知字段，整体损坏时重命名为 `settings.json.corrupt-<时间戳>`
后回退默认值。写入使用临时文件 + fsync + rename，失败返回 `E_SAVE_FAILED` 且不改内存。
`vault:create` / `vault:open` 成功后记录最近密码库；`vault:open` 额外接受最近列表中的路径，
仍拒绝渲染进程构造的任意路径。`app:bootstrap` 返回当前设置与最近列表，渲染层
`settings-store` 在 `SessionBridge` 引导时加载。

**启动与主题**：引导时若 `openLastVaultOnStart` 开启且存在 `lastVaultPath`，自动调用
`vault:open` 进入锁定页；失败回退欢迎页并显示固定提示。主题只支持浅色与跟随系统，
`App.tsx` 把设置写入 `documentElement` 数据属性；当前浅色 UI 下两者视觉一致，深色留待后续。
备份提醒关闭状态存于内存 `ui-store`，锁定或筛选重置不会清除，应用重启后重新计算。

**密码库设置即时生效**：自动锁定与剪贴板清除时长属于 `payload.vault.settings`，设置页经
`vault-store.updatePayload` 修改并走既有防抖保存。`SessionService` 在保存成功后比较
`autoLockMinutes`，变化时更新内部值并重启计时器（保留最后活动时间）；剪贴板后续复制通过
`getClipboardClearSeconds()` 读取最新 payload，已安排的清除任务不因设置变化而取消。
首页备份提醒由 `src/shared/backup-reminder.ts` 纯函数决定：开关开启、存在未备份修改，
且从未导出或距最近导出超过 7 天时显示；“去导出”只打开既有导出对话框，不自动导出或上传。
设置页只展示最近导出/修改时间与未备份状态，不读取凭据字段、路径或备注。

**生产启动与安全校验**：打包环境先清空应用菜单，再读取构建后的
`out/renderer/index.html`，校验 CSP meta 至少包含 `default-src 'self'`、
`script-src 'self'`（无 `unsafe-inline`/`unsafe-eval`）、`connect-src 'none'`、
`object-src 'none'`、`base-uri 'none'`、`form-action 'none'` 与
`frame-ancestors 'none'`。校验失败时记录固定 `security.csp.invalid` 事件、显示固定错误并退出，
不创建窗口；开发环境跳过该校验并保留默认菜单，以免 Vite HMR 被误判。

**主进程日志**：`LoggerService` 只接受结构化事件，允许字段限定为时间、级别、事件名、
错误码、结果、版本、平台、脱敏堆栈与计数；键名匹配
`/password|secret|token|credential|master/i` 的字段被丢弃，异常只保留类型、错误码与
`at` 调用帧。日志写入安装版 `<userData>/logs/app.log` 或免安装版
`<portableDir>/data/logs/app.log`，2 MB 轮转并保留 3 份历史，串行写入；目录或写入失败
静默降级，不阻断业务。启动与保存失败以固定事件记录，退出前刷新队列。

**E2E 与性能基准边界**：E2E 用 Playwright 启动已构建的真实 Electron 应用，每次运行创建
独立临时目录；仅非打包构建且设置 `PW_E2E_USER_DATA_DIR` 时改写 `userData`，同一模式跳过
单实例锁，打包产物不读取该变量。原生文件对话框通过 `electronApp.evaluate` 在主进程替换为
按队列返回临时路径的替身，不进入业务 handler。核心流程覆盖创建、关闭重开、错误/正确解锁、
凭据 CRUD/收藏/搜索/删除、锁定清理与加密导入导出；运行方式见 `docs/E2E.md`。

性能基准使用同一启动方式，在临时密码库中构造 500 条凭据、1,000 个账号项、分类、标签与
1 张图片引用，重新解锁后测量首页首屏与搜索。首页列表按窗口滚动做行虚拟化
（`@tanstack/react-virtual`），按容器宽度计算响应式列数，只挂载可见行与少量 overscan；
搜索仍由 `src/shared/search.ts` 纯函数完成。基线、结果与阈值判定见 `docs/PERFORMANCE.md`，
机器可读输出为 `docs/benchmark-report.json`。

**发行构建与数据目录**：版本 0.2.0 使用 electron-builder 产出 Windows x64 的 NSIS 安装包与
Portable 免安装包。asar 只打包 `out/**/*`、`resources/**/*` 与 `package.json`，不包含 `src/`、
测试、源码映射或任何密码库。产物未做代码签名，Windows 可能提示“未知发布者”与 SmartScreen，
交付报告如实说明。安装版设置与日志位于 `<userData>/`；便携版在检测到
`PORTABLE_EXECUTABLE_DIR` 时写入 `<portableDir>/data/`，避免把用户数据写进临时解包目录。
发行前用 0.1.0 生成的密码库在 0.2.0 产物中解锁，确认 `.vault` 与 `settings.json` 格式未变。

## 5. IPC 契约

- 通道：`domain:action`，常量集中在 `src/shared/ipc-channels.ts`。
- 返回值：`Result<T>`；错误信息只使用固定文案，不含敏感字段。
- 入参：主进程必须再次 zod 校验；文件路径只接受对话框、最近列表或当前会话来源。
- 新增通道必须同时更新：`ipc-channels.ts`、`types/ipc.ts`、`preload/index.ts`、主进程 handler、契约测试。
- 通道域：`app:` 启动与设置引导、`dialog:` 系统对话框、`vault:` 密码库生命周期与读写、
  `clipboard:` 剪贴板、`password:` 密码生成、`backup:` 备份中心（列表/生成/验证/恢复）、
  `shell:` 系统浏览器、`settings:` 应用设置、`session:` 活动上报。
- 本机 IPC：浏览器桥接不走 `ipcMain`，而是 host ↔ 主实例的 Windows 命名管道
  （`\\.\pipe\keynest-<uuid>`），帧格式与 stdio 一致；连接信息写在 `<userData>/bridge.json`。

## 6. 测试与验证

```powershell
npm install
npm run verify        # typecheck + lint + 格式检查 + 单元测试 + OpenSpec 校验
npm run test:e2e      # 构建后运行核心流程 E2E
npm run benchmark     # 构建后运行 500 条凭据性能基准
npm run dev           # 启动应用（需 Electron 二进制）
npm run build         # 类型检查 + 生产构建
npm run dist          # Windows 安装包与免安装包
npm run report:hashes # 生成 dist 产物 SHA-256 清单
npm run smoke:packaged # 解包产物欢迎页与创建密码库冒烟
npm run smoke:upgrade  # 0.1.0 格式夹具在 0.2.0 解包产物中解锁
npm run dist:portable # 仅构建 Windows 免安装包
```

验证门禁细节见 `AGENTS.md`。当前测试覆盖框架契约、序列化与 schema、
加密容器、原子文件、会话与自动锁定、payload 迁移（版本判定/幂等/非进展保护）、
跨进程写入锁（获取/冲突/释放/陈旧判定/重入）、迁移写回集成（备份→迁移→写回→不重复迁移）、
密码生成器（字符集/长度/排除易混淆字符/随机源确定性/不写库/不落日志）、
安全检测（四项规则/PIN 口径/空密码不重复计数/不评分/不联网/不持久化）、
IPC handler、preload 契约、导入导出与合并冲突、
备份点、改密、页面交互、CSP/菜单/导航与权限加固、日志脱敏与轮转、完整生命周期集成，
以及创建/解锁/CRUD/搜索/锁定/导入导出的 Electron E2E 与 500 条凭据性能基准。

## 7. 当前实现边界

已实现（M8 加固与交付，含 M2–M7）：

- `.vault` 加密容器、KEK/DEK 两层密钥、AES-256-GCM 与 AAD、篡改检测。
- 创建、打开、解锁、手动/自动锁定、休眠/锁屏锁定、关闭。
- 原子保存、mtime/size 外部修改检测、路径授权。
- 六类凭据与账号项 CRUD、类型切换确认、默认项、删除确认。
- PNG/JPEG/WebP/SVG 图片校验、SHA-256 内容寻址、未引用图片清理。
- 分类/标签管理、收藏/置顶、首页卡片与详情明文显示（FR-012）。
- 保存前引用存在性、ID 唯一性、默认项唯一性和图片内容完整性校验。
- 本地全文搜索、类型/分类/标签筛选、命中账号项标注与结果空态。
- 首页收藏预览、按创建时间倒序的默认排序与最近使用记录写入。
- 详情与卡片按字段复制账号/邮箱地址/密码/PIN，完整卡号只在详情复制。
- 打开网站与快捷登录（打开网站并复制用户名，不复制密码、不自动填充）。
- 剪贴板按 `clipboardClearSeconds` 到期清理，锁定、关闭、退出时清理本应用内容。
- 加密导出（自定义密码或重新输入主密码，新 DEK/salt）、解密导入预览与非敏感统计。
- 覆盖导入（保留当前 vaultId/createdAt/settings/名称可选）与合并导入（规范化 URL/账号、
  分类/标签/图片复用、三种站点与账号冲突策略、批量与逐项选择）。
- 同源备份识别与合并阻断、导入前 `pre-import` 备份、改密前 `pre-rekey` 备份、迁移前
  `pre-migration` 备份、每会话一次 `.bak` 兜底备份（各备份保留最近 3 份）。
- 修改主密码：验证旧密码与会话 DEK，复用 DEK 更新 salt/KEK，保持当前会话解锁。
- 应用设置持久化（`settings.json` 原子写入、逐字段容错、损坏隔离与便携版路径）、
  最近密码库列表、启动时打开上次密码库、浅色/跟随系统主题。
- 设置页应用设置（主题、启动打开、备份提醒开关）、密码库安全设置（自动锁定、
  剪贴板清除时长、“从不”风险提示）与保存后即时生效。
- 首页备份提醒条（7 天阈值、会话内关闭）与设置页备份状态（最近导出/修改、未备份提示）。
- 生产启动 CSP 文件校验、打包环境菜单清空、结构化脱敏日志与 2 MB×3 轮转（M8）。
- 设置页密码库安全页面（改密表单）与首页/设置页导入导出入口。
- Playwright + Electron 核心流程冒烟（创建、解锁、CRUD、搜索、锁定、导入导出）（M8）。
- 500 条凭据 / 1,000 账号项性能基准与首页窗口滚动虚拟化（M8）。
- 0.2.0 Windows x64 NSIS 安装包与 Portable 免安装包、asar 内容检查与产物哈希（M8）。
- OpenSpec 变更 `add-vault-lifecycle`、`add-credential-management`、
  `add-search-and-home-filters`、`add-quick-actions`、`add-import-export`、
  `add-settings-and-reminders`、`harden-and-deliver` 与 `keynest-2-vault-compatibility`
  的规格与测试。
- payload 迁移框架（版本检测先于严格校验、注册表逐级迁移、幂等与非进展保护）、
  解锁时自动迁移 + 迁移前加密备份 + 原子写回、迁移元数据随 `UnlockResult` 返回。
- 跨进程写入锁 `file-lock.ts`（`<vault>.lock` 独占创建、PID/过期判定、同进程可重入、
  退出释放）与 `E_FILE_LOCKED` 错误码，接入保存、改密、迁移写回与创建路径。
- 本地密码生成器：`src/shared/password-generator.ts` 纯函数（固定字符集、长度 8–128、
  排除易混淆字符、每字符集至少一个代表、Fisher–Yates 打乱）、`password:generate` IPC 通道
  （主进程 `crypto.randomInt` 无偏采样、锁定态拒绝）与凭据表单生成器面板
  （明文展示、重新生成、复制、填入前覆盖确认）。
- 本地安全检测：`src/shared/security-audit.ts` 纯函数（弱密码/重复密码/长期未更新/资料不完整
  四项规则）与 `/vault/security` 安全中心页面（分类计数、行虚拟化、点击跳转详情、不评分）。
- 密码历史：`CredentialItem.passwordHistory`（每项最多 10 条、倒序）、payload `schemaVersion = 3`
  与内置 2→3 迁移（只补空数组、幂等）、`src/shared/password-history.ts` 纯函数、
  三条记录路径（表单保存 / 导入覆盖 / 历史恢复）与详情页历史面板（明文展示、复制、
  恢复前二次确认、超过 5 条折叠）。
- 回收站：`VaultPayload.trash`（`TrashEntry = { id, credential, deletedAt }`，上限 5000）、
  payload `schemaVersion = 4` 与内置 3→4 迁移、删除改软删除、恢复（同 id 换新 id、
  分类/标签缺失降级）、永久删除与清空、`/vault/trash` 页面、图片引用扫描纳入回收站、
  导出与导入剥离回收站。

仍为占位或后续增量：

- 深色主题与密码强度提示尚未实现。
- 生成器选项尚未持久化到 `settings.json`（会话内状态，重启回到默认）。
- 安全检测阈值（12 位、180 天）为固定常量，尚未做成可配置项。

安全约束不变：生产安全策略（CSP、导航拦截、权限拒绝）已落到框架层，后续业务不得放宽；
数据模型按 v0.2：`VaultPayload.credentials`、`Credential.items`、`schemaVersion = 4`；
旧的 `sites/accounts` 只允许通过显式迁移处理。

## 8. 增量实施顺序（对应设计 §16）

M0 技术验证 → M1 框架与 IPC → M2 密码库生命周期 → M3 凭据与账号项 →
M4 搜索与首页 → M5 快捷操作 → M6 导入导出 → M7 设置与提醒 → M8 加固与交付。

每个里程碑拆成独立 OpenSpec 变更，一次只做一个可验证增量。
