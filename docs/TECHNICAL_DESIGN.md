# 钥匣 · KeyNest 技术设计文档

- **文档版本**：v0.2
- **创建日期**：2026-12-17
- **对应需求**：`REQUIREMENTS.md` v0.2
- **文档状态**：v0.2 凭据需求修订；修订补充章节为权威规格，旧版网站中心章节仅作历史技术参考；文末 §5–§8 为 v0.2.1 增补（schema 版本策略、迁移框架、跨进程写入锁、密码生成器、本地安全检测）
- **目标阶段**：MVP
- **技术方案结论**：Electron + React + TypeScript 的本地桌面应用；v0.2 使用自包含加密 `.vault` 凭据库，无服务端、无数据库、无在线依赖；核心格式需跨平台可迁移

---

## 目录

1. [文档目的与范围](#1-文档目的与范围)
2. [技术目标与约束](#2-技术目标与约束)
3. [技术选型](#3-技术选型)
4. [总体架构](#4-总体架构)
5. [密码库文件格式](#5-密码库文件格式)
6. [数据模型](#6-数据模型)
7. [密钥与会话管理](#7-密钥与会话管理)
8. [核心业务流程](#8-核心业务流程)
9. [主进程与渲染进程接口（IPC）](#9-主进程与渲染进程接口ipc)
10. [前端设计](#10-前端设计)
11. [安全设计](#11-安全设计)
12. [稳定性与容错](#12-稳定性与容错)
13. [性能设计](#13-性能设计)
14. [构建、打包与分发](#14-构建打包与分发)
15. [测试策略](#15-测试策略)
16. [实施计划](#16-实施计划)
17. [需求追溯矩阵](#17-需求追溯矩阵)
18. [待确认技术决策](#18-待确认技术决策)
19. [风险与对策](#19-风险与对策)
20. [附录](#20-附录)

---

## 1. 文档目的与范围

本文档记录 `REQUIREMENTS.md` v0.2 的工程方案。注意：原第 1–20 节仍含 v0.1 网站模型；文末 v0.2 修订节定义了覆盖规则和目标模型，开发按该修订节执行。

- 桌面应用技术选型与进程架构；
- 密码库文件的二进制格式、加密方案和版本策略；
- 数据模型、导入导出与冲突合并规则；
- 主进程 / 渲染进程职责划分与 IPC 契约；
- 页面结构、交互规则、安全加固、测试与打包方案；
- MVP 实施顺序与需求追溯。

本文档只描述设计，不包含成品代码。所有与业务规则相关的取舍集中在第 18 节列出，评审确认后再进入开发。

---

## 2. 技术目标与约束

### 2.1 来自需求的硬约束

| 编号 | 约束 | 设计落点 |
| --- | --- | --- |
| C1 | 不需要服务器、在线数据库和部署 | 纯本地桌面应用，无后端，无网络请求 |
| C2 | 每个用户独立的本地密码库 | 一个 `.vault` 文件即一个密码库，应用本身可分发给多人 |
| C3 | 敏感字段不得明文持久化 | 整个业务数据负载加密后写入磁盘，主密码不落盘 |
| C4 | 首版优先 Windows | Windows 10/11 x64 为主要目标；技术栈不绑定 Windows 专有 API |
| C5 | 离线可用 | 核心功能不依赖网络；程序内禁止远程资源加载 |
| C6 | 数据可迁移 | 密码库自包含（含图片），加密导出/导入可跨电脑恢复 |
| C7 | 不承诺自动登录 | “打开网站”仅调用系统默认浏览器打开 URL |
| C8 | 文件损坏不破坏现有数据 | 原子写入、导入前备份、失败不覆盖原文件 |
| C9 | 数百网站下保持流畅 | 内存索引 + 列表虚拟化 + 防抖保存 |
| C10 | 其他用户可直接使用 | 提供安装包与免安装版本，无需配置环境 |

### 2.2 技术质量目标

| 维度 | 目标 |
| --- | --- |
| 安全 | 磁盘上的密码库无任何可读业务明文；篡改可被检测；日志/错误信息零敏感内容 |
| 可靠 | 保存过程断电/崩溃不破坏旧文件；导入失败不影响当前密码库 |
| 可维护 | 加密、文件格式、合并逻辑独立成可单测模块；格式带版本号 |
| 可测试 | 核心逻辑（crypto / container / merge / url / search）不依赖 UI 可单测 |
| 可分发 | 单命令构建安装包与免安装包；无原生运行时依赖 |
| 性能 | 500 条凭据规模下解锁 < 1s、搜索 < 50ms、保存 < 300ms（20MB 密码库） |

### 2.3 明确不做（防止范围扩散）

- 不做服务端、在线数据库、账号体系、云同步、多人协作。
- 不做浏览器扩展、自动填充（后续阶段独立项目）。
- 不做 CSV 明文导入（除非第 18 节确认后追加）。
- 不做自动更新与任何联网遥测。
- 不记录、不上报任何密码库内容。

---

## 3. 技术选型

### 3.1 桌面框架对比

| 方案 | 优势 | 劣势 | 结论 |
| --- | --- | --- | --- |
| **Electron + React + TypeScript** | 生态成熟；Node 内置 `crypto`（scrypt / AES-GCM）零原生依赖；`electron-builder` 可同时产出 NSIS 安装包与免安装包；Web UI 开发效率高；跨平台路径清晰 | 安装包体积约 100MB；内存占用较高 | **推荐，MVP 采用** |
| Tauri 2 + React | 安装包小（~10MB）；Rust 侧加密库强；内存低 | 需要 Rust 工具链；Windows WebView2 依赖；团队学习与打包成本更高 | 备选，若体积是硬指标再切换 |
| .NET WPF / WinUI 3 | Windows 原生体验；单文件发布 | 无跨平台；Web 技能无法复用；第三方 UI 组件成本高 | 不推荐 |

**结论**：MVP 使用 Electron。加密、文件格式和业务数据层全部放在可替换的 TypeScript 模块中，未来若要迁移 Tauri，只需重写外壳与 IPC 层，核心逻辑可复用。

### 3.2 技术栈清单

| 类别 | 选型 | 说明 |
| --- | --- | --- |
| 运行时 | Electron 最新稳定版（≥ 33） | 启用 sandbox、contextIsolation |
| 语言 | TypeScript 5（strict） | 主/渲染/共享代码统一 |
| UI | React 18 + Ant Design 5 + @ant-design/icons | 表单、弹窗、反馈组件齐全，中文场景成熟 |
| 状态管理 | Zustand | 轻量，适合单密码库内存状态 |
| 路由 | react-router-dom（HashRouter） | 兼容 `file://` 加载 |
| 表单校验 | Ant Design Form + zod（共享 schema） | 渲染层即时反馈，主进程二次校验 |
| 构建 | electron-vite + electron-builder | 开发热更新、生产打包 |
| 加密 | Node `crypto`：`scrypt`、`aes-256-gcm`、`randomBytes`、`randomUUID`、`createHash` | 无第三方原生依赖 |
| 压缩 | Node `zlib`（gzip） | 减小密码库体积 |
| 测试 | Vitest + @testing-library/react + Playwright（Electron） | 单元 / 组件 / 端到端 |
| 日志 | 自研轻量 logger（主进程） | 结构化事件，强制脱敏 |
| 代码规范 | ESLint + Prettier | 统一风格 |

### 3.3 关键依赖说明

- **不引入 SQLite / lowdb / IndexedDB**：需求明确“不使用数据库”。密码库是单个加密 JSON 负载，规模（数百网站）完全在内存处理范围内。
- **不引入 axios / 任何网络库**：核心功能离线；不发起网络请求。
- **不引入远程字体、CDN、在线图标**：所有静态资源随包分发。
- **不引入第三方密码学实现**：仅使用 Node 官方 `crypto`，降低供应链风险。

### 3.4 运行环境

- Windows 10 1809+ / Windows 11，x64。
- 不要求安装 Node.js、数据库或运行库（Electron 自带 Chromium/Node）。
- 后续 macOS / Linux 版本复用同一套渲染层与核心模块，仅新增打包目标与平台集成代码。

---

## 4. 总体架构

### 4.1 进程模型与信任边界

```text
┌──────────────────────────── Renderer（Chromium）────────────────────────────┐
│ React 页面 / 组件 / Zustand 状态 / 搜索索引 / 表单校验                      │
│ 通过 window.workbench（preload 暴露的窄接口）访问系统能力                    │
└───────────────────────────────────┬─────────────────────────────────────────┘
                                    │ IPC（contextBridge + 白名单 + zod 校验）
┌───────────────────────────────────▼─────────────────────────────────────────┐
│ Main（Node.js，无 UI）                                                       │
│  SessionService      VaultFileService     CryptoService                      │
│  ClipboardService    SettingsService      LoggerService                      │
│  DialogService       ShellService         AutoLockService                    │
└───────────────────────────────────┬─────────────────────────────────────────┘
                                    │ fs / OS API
                    本地磁盘：*.vault、settings.json、logs/
```

职责划分：

| 层 | 负责 | 不负责 |
| --- | --- | --- |
| Renderer | 页面渲染、表单、搜索/筛选、内存中密码库数据、交互反馈 | 密钥派生、文件读写、剪贴板定时清除、外部 URL 打开 |
| Preload | 用 `contextBridge` 暴露类型化、白名单化的 API | 业务逻辑、持有密钥 |
| Main | 密钥生命周期、加解密、文件读写与原子保存、导入导出落盘、剪贴板、系统对话框、打开浏览器、空闲计时、日志、设置文件 | 页面布局、业务展示逻辑 |

信任边界说明：

- 解锁状态下，明文密码必然存在于渲染进程内存中（用于展示与复制），这是所有密码管理器的共同事实；通过 CSP、禁用远程内容、禁止 `nodeIntegration` 等把渲染进程被注入的风险降到最低。
- 主密码从渲染进程的输入框通过 IPC 交给主进程派生密钥，输入框随即清空，不写入任何持久化状态。
- 渲染进程永远拿不到文件系统任意读写能力；打开/保存路径只能来自系统对话框或最近文件列表。

### 4.2 共享核心模块

以下模块放在 `src/shared/`，主进程与渲染进程都可引用，纯函数、无副作用：

| 模块 | 职责 |
| --- | --- |
| `types/` | 数据模型、IPC 请求/响应、错误码 |
| `schemas/` | zod 校验（payload、site、account、import 参数等） |
| `url.ts` | URL 规范化、合法性校验、域名提取、冲突判定键 |
| `merge.ts` | 导入合并、冲突检测、ID 重映射、标签/图片去重 |
| `search.ts` | 构建搜索句柄、关键词匹配（不索引密码） |
| `constants.ts` | 限制值、超时与选项枚举 |
| `migrations/` | payload `schemaVersion` 的逐版本迁移函数 |

### 4.3 目录结构

```text
keynest/
├─ package.json
├─ electron.vite.config.ts
├─ electron-builder.yml
├─ tsconfig.json
├─ src/
│  ├─ main/
│  │  ├─ index.ts                 # app 生命周期、单实例、窗口
│  │  ├─ window.ts                # BrowserWindow 安全配置
│  │  ├─ security.ts              # CSP、权限拒绝、导航拦截
│  │  ├─ ipc/
│  │  │  ├─ index.ts              # 注册所有 handler
│  │  │  ├─ vault.ts
│  │  │  ├─ clipboard.ts
│  │  │  ├─ shell.ts
│  │  │  ├─ dialog.ts
│  │  │  └─ settings.ts
│  │  └─ services/
│  │     ├─ crypto.ts             # KDF / AES-GCM / 容器序列化
│  │     ├─ vault-file.ts         # 读写、原子保存、备份、恢复
│  │     ├─ session.ts            # 解锁状态、DEK、自动锁定
│  │     ├─ clipboard.ts          # 复制、哈希校验、定时清除
│  │     ├─ settings.ts           # settings.json
│  │     ├─ logger.ts             # 脱敏日志
│  │     └─ paths.ts              # userData / portable 数据目录
│  ├─ preload/
│  │  └─ index.ts                 # contextBridge API
│  ├─ renderer/
│  │  ├─ index.html               # CSP meta
│  │  └─ src/
│  │     ├─ main.tsx
│  │     ├─ App.tsx
│  │     ├─ routes/
│  │     │  ├─ WelcomePage.tsx
│  │     │  ├─ CreateVaultPage.tsx
│  │     │  ├─ OpenVaultPage.tsx
│  │     │  ├─ HomePage.tsx
│  │     │  ├─ SiteDetailPage.tsx
│  │     │  ├─ SettingsPage.tsx
│  │     │  └─ LockedScreen.tsx
│  │     ├─ components/
│  │     │  ├─ SiteCard.tsx
│  │     │  ├─ SiteFormDrawer.tsx
│  │     │  ├─ CredentialItemFormDrawer.tsx
│  │     │  ├─ SearchBar.tsx
│  │     │  ├─ CategoryFilter.tsx
│  │     │  ├─ ImagePicker.tsx
│  │     │  ├─ ImportDialog.tsx
│  │     │  ├─ ExportDialog.tsx
│  │     │  └─ PasswordField.tsx
│  │     ├─ stores/
│  │     │  ├─ sessionStore.ts
│  │     │  ├─ vaultStore.ts
│  │     │  └─ uiStore.ts
│  │     ├─ hooks/
│  │     ├─ styles/
│  │     └─ utils/
│  ├─ shared/
│  │  ├─ types/
│  │  ├─ schemas/
│  │  ├─ migrations/
│  │  ├─ constants.ts
│  │  ├─ error-codes.ts
│  │  ├─ url.ts
│  │  ├─ merge.ts
│  │  └─ search.ts
│  └─ test/
│     ├─ unit/
│     ├─ integration/
│     └─ e2e/
├─ resources/                     # 应用图标等本地静态资源
└─ docs/
```

### 4.4 关键运行时数据流

**保存链路**（渲染进程持有业务数据，主进程只负责加密落盘）：

```text
用户提交表单
  → vaultStore 更新内存 payload（revision + 1）
  → 500ms 防抖（连续操作合并）
  → IPC vault:save(payload)
  → Main 用 zod 校验结构与大小限制
  → canonical JSON → gzip → AES-256-GCM(DEK)
  → 写同目录临时文件 → fsync → rename 覆盖目标文件
  → 返回 { savedAt, revision }
  → Renderer 标记已保存
```

**解锁链路**：

```text
用户输入主密码
  → IPC vault:unlock(password)
  → Main: scrypt(password, salt) → KEK
  → AES-GCM 解密 header.wrappedDek → DEK
  → AES-GCM 解密 payload → 解压 → JSON.parse → schema 校验/迁移
  → 返回 payload 给 Renderer
  → Renderer 填充 vaultStore，进入主工作台
```

---

## 5. 密码库文件格式

### 5.1 设计原则

1. **单文件自包含**：网站、账号、标签、图片、元数据全部在同一个文件中，复制文件即可迁移。
2. **全量加密**：除必要技术参数外，业务数据一律加密；文件名之外不暴露网站名、账号等。
3. **可认证**：使用 AEAD（AES-256-GCM），任何字节被篡改都会在解密时失败。
4. **可演进**：容器版本号（`containerVersion`）与数据版本号（`schemaVersion`）分离，分别应对加密格式升级和数据结构升级。
5. **可迁移**：不绑定设备、用户目录或操作系统；密码只决定能否打开，不影响文件搬运。

### 5.2 容器二进制布局

文件扩展名：`.vault`（MIME 无所谓，内部格式自描述）。

```text
+---------------------------------------------------------------+
| Magic "PWVB"            4 bytes   ASCII                       |
| Container Version       2 bytes   uint16 BE，当前为 1          |
| Header Length           4 bytes   uint32 BE，上限 64 KB        |
| Header JSON             N bytes   UTF-8，字段见 5.3            |
| Payload Ciphertext      M bytes   gzip(JSON) 的 AES-GCM 密文   |
|                                   （密文末尾由 Node 附加 16B tag）|
+---------------------------------------------------------------+
```

- 总大小上限 512 MB（导入时校验，防止异常文件耗尽内存）。
- `Header Length` 上限 64 KB；超出即判定文件损坏。
- 不使用 JSON 包裹整个文件，避免 Base64 膨胀与流式处理困难。

### 5.3 Header 字段

Header 为明文 JSON，只包含解密所需的技术参数和随机标识，不包含网站名、账号、备注等个人数据。

```json
{
  "containerVersion": 1,
  "vaultId": "0f6c2c3e-8a1b-4c9e-9f7a-2b1d3e4f5a6b",
  "kdf": {
    "algo": "scrypt",
    "n": 65536,
    "r": 8,
    "p": 1,
    "keyLength": 32,
    "salt": "<base64, 16 bytes>"
  },
  "cipher": {
    "algo": "aes-256-gcm",
    "tagLength": 16
  },
  "wrappedDek": {
    "nonce": "<base64, 12 bytes>",
    "data": "<base64, DEK 密文 + 16B tag>"
  },
  "payload": {
    "nonce": "<base64, 12 bytes>",
    "compression": "gzip"
  },
  "appVersion": "0.1.0"
}
```

| 字段 | 约束 | 说明 |
| --- | --- | --- |
| `containerVersion` | 整数，当前 1 | 与文件头第 5–6 字节一致，不一致视为损坏或版本不支持 |
| `vaultId` | UUIDv4 | 随机生成，用于识别“同一个密码库”，导入时提示同源文件 |
| `kdf.algo` | `scrypt`（保留 `argon2id` 扩展位） | 未来可升级 |
| `kdf.n/r/p` | 读取时做上下界校验（如 `n ∈ [2^14, 2^20]`） | 防止恶意文件制造超长计算 |
| `kdf.salt` | 16 字节随机 | 每个密码库独立；修改主密码时重新生成 |
| `wrappedDek` | 32 字节 DEK 的 GCM 密文 | 主密码只保护这一小段数据 |
| `payload.compression` | `gzip` | 解压时限制最大输出（512 MB） |
| `appVersion` | 语义化版本 | 仅用于诊断，不参与业务逻辑 |

### 5.4 Payload 结构

Payload 是加密前的 JSON，gzip 后整体加密。顶层结构：

```json
{
  "schemaVersion": 1,
  "vault": {
    "id": "0f6c2c3e-8a1b-4c9e-9f7a-2b1d3e4f5a6b",
    "name": "我的密码库",
    "createdAt": "2026-12-17T08:00:00.000Z",
    "updatedAt": "2026-12-17T09:30:00.000Z",
    "revision": 42,
    "lastExportedAt": null,
    "settings": {
      "autoLockMinutes": 15,
      "clipboardClearSeconds": 30
    }
  },
  "categories": [],
  "tags": [],
  "images": {},
  "sites": []
}
```

| 顶层字段 | 说明 |
| --- | --- |
| `schemaVersion` | 数据结构版本，当前 1；由迁移模块处理升级 |
| `vault` | 密码库元数据、设置、修订号 |
| `categories` | 分类列表（含默认分类） |
| `tags` | 标签列表 |
| `images` | 图片资源字典，键为 SHA-256 |
| `sites` | 网站列表，账号内嵌在站点下 |

### 5.5 密钥层级（KEK / DEK）

采用两层密钥，好处是修改主密码时不需要理解业务数据，只需要重新包裹 DEK：

```text
主密码 ── scrypt(salt, N,r,p) ──▶ KEK (32B)
                                     │
                                     │ AES-256-GCM 解包
                                     ▼
                             DEK (32B, 随机生成)
                                     │
                                     │ AES-256-GCM 解密
                                     ▼
                          Payload 明文（JSON → gzip 前）

导出密码 ── scrypt(新 salt) ──▶ KEK' → 解包导出文件中的 wrappedDek'
```

- `DEK` 在创建密码库时由 `crypto.randomBytes(32)` 生成，只在内存中出现。
- `KEK` 每次解锁时根据用户输入实时派生，用完即丢弃。
- `wrappedDek` 用 KEK 加密 DEK，AAD 绑定容器版本、vaultId、KDF 参数、加密算法，防止参数被替换。
- 修改主密码：验证旧密码 → 生成新 salt → 重新派生 KEK → 用新 KEK 包裹同一 DEK → 重写文件（payload 重新加密，见 7.4）。
- 导出：生成**新的随机 DEK'**，用导出密码派生的 KEK' 包裹，再用 DEK' 重新加密 payload。这样导出文件的密钥与主密码库密钥解耦，降低一份文件泄露牵连另一份的风险。

### 5.6 加解密参数与 AAD

| 项目 | 参数 |
| --- | --- |
| KDF | scrypt，N = 65536（2^16），r = 8，p = 1，dkLen = 32（内存约 64 MiB） |
| 对称加密 | AES-256-GCM，96-bit 随机 nonce（每次写文件重新生成），128-bit tag |
| 压缩 | gzip，默认级别 6 |
| 随机数 | 一律 `crypto.randomBytes`，不使用 `Math.random` |
| DEK 包裹 AAD | `canonicalStringify({ containerVersion, vaultId, kdf, cipher })` |
| Payload AAD | `Magic || containerVersion || Header 原始字节` |

说明：

- 主密码派生目标耗时 250–600ms（普通办公机）。参数写入 Header，未来可在新库上提高成本，旧库保持原参数可读。
- **实现注意**：Node `crypto.scrypt` 默认 `maxmem` 为 32 MiB，而 N=65536、r=8 需要约 64 MiB，必须显式传入 `maxmem`（建议 128 MiB），否则派生会直接抛错。调用形态：`scrypt(password, salt, 32, { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 })`。
- 任何 Header 字段被改写（包括 KDF 参数、payload nonce）都会导致 payload 认证失败；`wrappedDek` 被改写会导致 DEK 解包失败。两种失败统一提示“密码错误或文件已损坏”，不向用户区分具体原因。
- 修改主密码或导出时 Header 会变化，因此 payload 必须重新加密（GCM 不允许更换 AAD 后复用密文）；这也顺便更换 payload nonce。

### 5.7 版本策略

| 版本 | 位置 | 兼容规则 |
| --- | --- | --- |
| `containerVersion` | 文件头（2 字节）+ Header | 只支持 ≤ 当前实现版本；高于当前版本直接拒绝，提示升级应用 |
| `schemaVersion` | payload 内 | 打开/导入时逐版本迁移到当前版本；高于当前版本拒绝导入；迁移只在内存中进行，下次保存写回新版本 |
| `appVersion` | Header | 仅记录，不参与兼容判断 |

迁移函数规范：

```ts
type Migration = (payload: unknown) => unknown;

// migrations[1] 把 schemaVersion 1 迁移到 2
const migrations: Record<number, Migration> = {};
```

MVP 只有 `schemaVersion = 1`，迁移框架先搭好，后续版本按需添加。

### 5.8 原子写入与备份策略

**普通保存**：

1. 在目标文件同目录创建临时文件 `.<vault-name>.tmp-<pid>-<random>`。
2. 写入完整密文，`fsync` 落盘。
3. 关闭句柄后 `rename` 覆盖目标文件（Windows 上 libuv 使用 `MoveFileEx` 替换语义）。
4. 删除失败残留的临时文件（启动时清理超过 24 小时的 `.tmp-*`）。

任何一步失败：目标文件保持原样，返回 `E_SAVE_FAILED`，渲染进程保留未保存标记并提示重试。

**备份点**：

| 时机 | 行为 |
| --- | --- |
| 每次成功打开/解锁 | 若 `.bak` 不存在或早于 24 小时，复制当前文件为 `<vault>.bak`（每会话最多一次），作为近期兜底备份 |
| 导入前 | 自动复制当前文件为 `<vault>.pre-import-<yyyyMMddHHmmss>.vault`，最多保留 3 份 |
| 修改主密码前 | 复制当前文件为 `<vault>.pre-rekey-<时间戳>.vault` |
| 打开时发现主文件损坏且 `.bak` 存在 | 提示用户可尝试从备份恢复（不自动覆盖） |

**外部修改检测**：主进程记录打开时的 `mtimeMs` 与 `size`；每次保存前重新 `stat`，若发生变化则拒绝保存并返回 `E_FILE_MODIFIED`，由用户选择“重新加载文件”或“覆盖保存”。配合单实例锁，降低多开互相覆盖的概率。

### 5.9 损坏与异常文件处理

- Magic 不匹配 → `E_FILE_CORRUPT`。
- `containerVersion` 过高 → `E_UNSUPPORTED_VERSION`。
- Header 超长 / JSON 解析失败 / 字段缺失 → `E_FILE_CORRUPT`。
- GCM 认证失败 → `E_BAD_PASSWORD_OR_CORRUPT`（统一提示，不区分）。
- 解压输出超过上限 / JSON 超出结构限制 → `E_FILE_CORRUPT`。
- 任何失败都不写目标文件、不覆盖当前内存数据。

---

## 6. 数据模型

### 6.1 TypeScript 定义

```ts
export type IsoDateTime = string; // ISO 8601 UTC

export type AutoLockMinutes = 5 | 15 | 30 | 0; // 0 = 从不
export type ClipboardClearSeconds = 30 | 60 | 0; // 0 = 从不

export interface VaultSettings {
  autoLockMinutes: AutoLockMinutes;
  clipboardClearSeconds: ClipboardClearSeconds;
}

export interface VaultMeta {
  id: string;
  name: string;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  revision: number;
  lastExportedAt: IsoDateTime | null;
  settings: VaultSettings;
}

export interface Category {
  id: string;
  name: string;
  builtin: boolean;
  order: number;
}

export interface Tag {
  id: string;
  name: string;
}

export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/svg+xml';

export interface ImageAsset {
  id: string;          // sha256 hex，内容寻址，天然去重
  mime: ImageMime;
  size: number;        // 字节
  sha256: string;
  data: string;        // base64
  createdAt: IsoDateTime;
}

export interface CredentialItem {
  id: string;
  name: string;        // 账号名称，必填，如“客服账号”
  username: string;    // 允许为空（某些网站仅用手机号/第三方登录）
  password: string;    // 允许为空（无密码账号）
  notes: string;
  isDefault: boolean;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface Site {
  id: string;
  name: string;
  url: string;         // 规范化保存后的地址
  imageId: string | null;
  categoryId: string | null;
  tagIds: string[];
  notes: string;
  favorite: boolean;
  pinned: boolean;
  accounts: CredentialItem[];
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  lastUsedAt: IsoDateTime | null;
}

export interface VaultPayload {
  schemaVersion: 1;
  vault: VaultMeta;
  categories: Category[];
  tags: Tag[];
  images: Record<string, ImageAsset>; // key = imageId = sha256
  sites: Site[];
}
```

### 6.2 字段规则

| 字段 | 规则 |
| --- | --- |
| 密码库名称 | 必填，1–64 字符，去首尾空白 |
| 主密码 | 必填，最少 8 字符，建议 ≥ 12；不限制字符集；不写入任何持久化介质 |
| 凭据名称 | 必填，1–100 字符 |
| 凭据网址 | 可选；非空时为 1–2048 字符，仅允许 `http:` / `https:`；缺省协议补 `https://` |
| 网站备注 | 0–10,000 字符 |
| 账号名称 | 必填，1–64 字符 |
| 用户名 | 0–256 字符 |
| 密码 | 0–1024 字符；允许任意字符（含空格、中文、符号） |
| 账号备注 | 0–5,000 字符 |
| 分类名 / 标签名 | 1–32 字符；同类型内忽略大小写与首尾空白后唯一 |
| 每条凭据的标签数 | ≤ 20 |
| 每条凭据的账号项数 | ≤ 200（防异常数据，正常场景远小于此） |
| 图片 | 单张 ≤ 2 MB，单库图片总量 ≤ 100 MB；类型仅 PNG/JPEG/WEBP/SVG |
| 凭据总数 | ≤ 5,000（超出时仍可读，但保存前提示） |
| 密码库总大小 | ≤ 512 MB |

### 6.3 分类与默认数据

- 一个网站**属于一个分类**（可为空），拥有**多个标签**（可为空）。
- 首次创建密码库时写入默认分类：办公、财务、客服、运营、开发、邮箱、其他（`builtin: true`）。
- 用户可新增、重命名、删除自定义分类；删除分类时，其下网站变为“未分类”（二次确认）。
- 默认分类可重命名，不可删除（避免用户误删后列表混乱）；具体以设置页交互为准。
- 标签全局共享，创建网站时可输入新标签即时创建。

### 6.4 图片资源

- 以内容哈希（SHA-256）作为 `imageId`，同一图片多处引用只存一份。
- 上传时在渲染进程读取 `File` → `ArrayBuffer` → 校验 MIME 与体积 → 转 base64 写入 payload。
- 不做联网 favicon 抓取。无图片时展示本地生成的“首字母/首字符头像”（按名称哈希取色），满足“不强制依赖网络”。
- SVG 处理（安全关键）：
  - 仅允许以 `<img src="data:image/svg+xml;base64,...">` 方式渲染，图片上下文不执行脚本；
  - 入库前做文本级黑名单校验，拒绝包含 `<script`、`on*=` 事件属性、`javascript:`、`<foreignObject`、`<iframe`、外部 `href`/`xlink:href`、`<!ENTITY` 的内容；
  - 单张 SVG 限制 512 KB；校验失败提示用户改用 PNG。
- 删除网站/替换图片后，若某图片不再被任何网站引用，保存时清理对应 `images` 条目（避免文件膨胀）。

### 6.5 默认账号规则

- 同一网站最多一个 `isDefault = true`；设置新的默认账号时自动清除其他账号的默认标记。
- 删除默认账号后，该网站暂无默认账号（不自动递补），快捷登录进入账号选择。
- 默认账号只影响“快捷登录”和卡片上的“复制用户名”快捷动作，不影响数据本身。

### 6.6 数据一致性约束

保存前由主进程校验：

- `vault.id` 与 Header `vaultId` 一致；
- 所有 `categoryId`、`tagIds[]`、`imageId` 引用存在；
- 每个 site 的 `accounts[].id` 唯一，site id 全局唯一；
- 每个 site 最多一个默认账号；
- `vault.revision` 单调递增（相对主进程记录的上次保存值）。

校验失败返回 `E_INVALID_PAYLOAD`，不写盘，渲染进程保留修改。

---

## 7. 密钥与会话管理

### 7.1 会话状态机

```text
BOOT
 ├─ 无最近密码库 ──────▶ WELCOME ──创建──▶ UNLOCKED
 │                          │
 │                          └─打开已有文件─▶ LOCKED ──输入密码──▶ UNLOCKED
 │
 └─ 启用“启动时打开上次密码库” ─▶ LOCKED
                                     ▲
                                     │ 手动锁定 / 空闲超时 / 系统休眠恢复 / 关闭密码库
                                     └────────────── UNLOCKED
```

- 应用启动后若未解锁，不读取任何业务数据（payload 从未进入内存）。
- 锁定不是退出应用：保留文件路径、窗口状态和未解锁会话，只清除密钥与明文。
- “关闭密码库”回到 WELCOME，释放会话。

### 7.2 创建密码库流程

1. 用户填写名称、主密码、确认主密码、自动锁定时间。
2. 渲染进程校验（长度、两次一致）→ 弹出不可恢复提示（内联 + 创建确认）。
3. IPC `vault:create`：主进程生成 `vaultId`、salt、DEK → 构造空 payload → 加密写入用户选择的路径（默认位置见 14.4）。
4. 成功后直接进入解锁状态并返回 payload。
5. 任一步失败删除临时文件，不留半成品。

### 7.3 打开与解锁

**打开文件（首次）**：

1. 用户通过系统对话框选择 `.vault` 文件（或从最近列表选择）。
2. 主进程读取并校验 Header（不派生密钥，先排除明显损坏/版本不兼容）。
3. 要求输入密码；主进程派生 KEK、解包 DEK、解密 payload、校验/迁移。
4. 成功后进入 UNLOCKED，记录 `mtime/size` 基线，启动自动锁定计时。
5. 密码错误：返回统一错误 `E_BAD_PASSWORD_OR_CORRUPT`，不进入任何半解锁状态；连续失败采用递增延迟（300ms 起，单次最多 3s），不做永久锁定。

**锁定后再解锁**：文件路径已在会话中，只需输入密码。锁定会清除 DEK，重新解锁必须重新派生 KEK 并解包 DEK，不缓存任何密钥材料，保证锁定的确定性。

**打开导出文件**：格式与普通密码库完全一致，因此“打开密码库”可直接打开导出文件，输入导出时设置的密码即可；这也是迁移路径之一。

### 7.4 自动锁定

- 计时器放在主进程，避免渲染进程被阻塞或页面后台节流导致失效。
- 渲染进程在 `pointerdown / keydown / scroll / input` 时向主进程发送 `session:touch`，节流为每 5 秒最多一次；主进程更新 `lastActivityAt`。
- 主进程每 10 秒检查一次：`now - lastActivityAt ≥ autoLockMinutes` 则触发锁定。
- `autoLockMinutes = 0` 表示从不自动锁定（设置页需显示风险提示）。
- 系统休眠/锁屏（`powerMonitor` 的 `suspend` / `lock-screen`）立即触发锁定，恢复后停在锁定页。
- 锁定前的保存握手：
  1. 主进程发送 `vault:lock-pending`；
  2. 渲染进程若有未保存修改，立即执行一次保存；
  3. 渲染进程调用 `vault:lock-now`；
  4. 主进程最多等待 2 秒，超时强制锁定（安全优先，允许丢失最后一次未落盘修改并提示）。

锁定动作：

1. 清零内存中的 DEK（`buffer.fill(0)`）与 KEK。
2. 若剪贴板内容是本应用最近复制的秘密且哈希匹配，立即清空。
3. 广播 `vault:locked { reason }`。
4. 渲染进程清空 vaultStore，显示锁定页；安全加固模式下调用 `webContents.reload()` 丢弃页面堆内存（见 11.10）。
5. 主进程仅保留文件路径与会话状态，其余敏感数据（DEK、KEK、解密后的 payload）全部丢弃。

### 7.5 修改主密码

1. 必须处于解锁状态；用户输入旧密码、新密码、确认新密码。
2. 主进程用旧密码重新派生 KEK 并解包 DEK（验证旧密码）。
3. 生成新 salt → 新 KEK → 用新 KEK 包裹同一 DEK。
4. 用 DEK 重新加密 payload（Header 变化导致 AAD 变化）。
5. 先备份当前文件（`pre-rekey`），再原子写入。
6. 成功后更新会话中的 KEK 派生参数与 salt。

### 7.6 导出密码

- 导出时用户二选一：
  1. **使用主密码**：重新输入主密码（不复用内存中的 KEK），用新 salt 派生 KEK；
  2. **自定义导出密码**：最少 8 字符，两次确认。
- 导出文件使用**新的随机 DEK'** 重新加密 payload，导出密码只保护 DEK'。
- 导出文件与主库完全同构，可被“打开密码库”直接打开，也可被导入。
- 若用户选择“使用主密码”，导出文件与主库的密码相同但 salt、DEK 不同，互不影响。

### 7.7 内存中的敏感数据

- 主密码字符串从输入框取出后立即通过 IPC 发送，渲染状态中置空；不写入 localStorage / sessionStorage / 日志。
- 解锁状态下明文密码存在于渲染进程内存（展示、复制所需），无法完全避免；采取以下措施缩小暴露面：
  - 解锁后详情默认渲染密码或 PIN 原文，可手动隐藏；
  - 手动隐藏状态保持到离开账号项；锁定立即清除明文；
  - 锁定后页面 reload，释放 JS 堆中的旧数据；
  - 不把密码放入搜索索引、Redux devtools、错误上下文。
- DEK / KEK 只存在于主进程 `Buffer` 中；锁定后主动清零。Node/V8 不保证所有副本被擦除，这是进程内内存安全的已知边界，需在安全说明中如实描述。

### 7.8 威胁模型

| 场景 | 是否防护 | 措施 |
| --- | --- | --- |
| 磁盘/备份/网盘泄露密码库文件 | 是 | AES-256-GCM + scrypt，主密码未知则无法解密 |
| 密码库文件被篡改 | 是 | GCM 认证失败，拒绝打开 |
| 弱主密码被离线暴力破解 | 部分 | scrypt 成本 + 强度提示；无法杜绝弱密码 |
| 同机恶意软件 / 键盘记录 / 屏幕录制 | 否 | 超出本地应用能力边界，需在帮助中说明 |
| 他人使用未锁定的电脑 | 是 | 自动锁定、手动锁定、剪贴板清除 |
| 剪贴板被其他程序读取 | 部分 | 30/60 秒自动清除（仅清理本应用写入的内容） |
| 导出文件外泄 | 部分 | 独立导出密码、强提示文案；导出后文件安全由用户负责 |
| 图片包含后台截图敏感信息 | 提示 | 上传时提示不要包含密码、验证码、个人信息 |
| 恶意 SVG 造成 XSS | 是（尽力） | 仅 `<img>` 渲染 + 内容黑名单校验 |
| 应用被替换为恶意版本 | 否 | 后续可考虑代码签名；首版提示从可信来源获取 |

---

## 8. 核心业务流程

### 8.1 创建密码库

```text
Renderer: 表单校验 → 确认不可恢复提示 → IPC vault:create
Main:
  1. 校验参数（名称/密码长度/路径可写）
  2. vaultId = randomUUID()
  3. salt = randomBytes(16); DEK = randomBytes(32)
  4. header = { containerVersion, vaultId, kdf, cipher, ... }
  5. payload = 空库（默认分类、settings）
  6. canonical JSON → gzip → AES-GCM(payload)
  7. wrappedDek = AES-GCM(DEK, KEK, wrapAAD)
  8. 组装容器 → 临时文件 → fsync → rename
  9. 记录 mtime/size，进入 UNLOCKED
Renderer: 进入主工作台，显示空状态引导
```

### 8.2 保存

由每一次提交型操作触发（新增/编辑/删除/收藏/置顶/设置变更/导入应用/修改主密码后的数据变化），不按键盘逐字保存：

- 渲染进程更新 payload 后 `revision + 1`，标记 dirty，500ms 防抖后调用 `vault:save`。
- 主进程串行处理保存请求（Promise 队列）；若收到旧 revision 的保存请求，直接忽略并返回当前状态。
- 主进程校验通过后加密写入；失败时返回错误码，渲染进程保留 dirty 并在顶部提示“保存失败，点击重试”。
- 应用退出/锁定时强制 flush（最多等待 2 秒）。

### 8.3 加密导出

```text
用户：导出 → 选择保存位置 → 选择“使用主密码”或“自定义导出密码”
Main:
  1. 校验会话已解锁、payload 通过 schema 校验
  2. 目标路径不能等于当前密码库路径
  3. exportDek = randomBytes(32); exportSalt = randomBytes(16)
  4. exportKek = scrypt(导出密码, exportSalt)
  5. 生成新的 Header（沿用原 vaultId，导出时间记录在 payload 中）
  6. payload 用 exportDek 重新加密
  7. exportDek 用 exportKek 包裹
  8. 原子写入目标路径
Renderer: 成功后更新 payload.vault.lastExportedAt 并保存主库
```

导出文件包含：格式版本、加密参数、网站、账号、密码、分类、标签、收藏/置顶、图片、创建/更新时间。文件名建议 `<密码库名称>-backup-<yyyyMMdd>.vault`。

导出对话框必须常驻安全提示：文件含敏感信息，即使加密也不要放进公开共享目录或发送给不可信的人。

### 8.4 导入流程

```text
1. 用户选择导入文件与密码
2. Main 解密 + 校验（版本、结构、大小）→ 返回 payload 与统计信息
   - 失败：E_BAD_PASSWORD_OR_CORRUPT / E_UNSUPPORTED_VERSION，当前数据不动
3. Renderer 展示导入策略：
   - 覆盖当前密码库
   - 合并到当前密码库
   （选择性导入为第二阶段）
4. 合并模式下计算冲突，逐项/批量选择处理方式
5. 用户确认后：
   - Main 先创建 pre-import 备份
   - Renderer 生成最终 payload → vault:save
6. 成功后提示导入结果（新增/覆盖/跳过数量）
```

约束：

- MVP 要求导入目标处于解锁状态；新电脑迁移流程为：创建新密码库 → 导入 → 选择“覆盖当前密码库”（或直接用“打开密码库”打开导出文件后修改主密码）。
- 导入文件与当前密码库 `vaultId` 相同（导入自己的备份）时，覆盖策略给出明确提示；合并策略默认阻断并提示“这是同一个密码库的备份，建议使用覆盖”。
- 导入失败不写任何文件；pre-import 备份始终保留最近 3 份。

### 8.5 覆盖导入

- 用导入 payload 整体替换当前 payload。
- 保留当前密码库的 `vault.id`、`vault.createdAt`、主密码（重新加密由当前会话完成），更新 `updatedAt`、`revision`。
- 导入 payload 中的 `vault.name` 采用导入文件的值（用户可在确认页看到并选择“保留当前名称”）。
- 图片、分类、标签全部替换。

### 8.6 合并与冲突处理

**冲突判定键**：

| 对象 | 判定规则 |
| --- | --- |
| 网站 | 规范化 URL 相同（见 8.6.1） |
| 账号（同一合并后网站内） | 规范化用户名相同；用户名为空时用规范化账号名称 |
| 分类 / 标签 | 规范化名称相同 → 复用当前库中的条目 |
| 图片 | SHA-256 相同 → 复用（内容寻址天然去重） |

#### 8.6.1 URL 规范化

```ts
function canonicalUrlKey(raw: string): string {
  const u = new URL(raw);
  const protocol = u.protocol.toLowerCase();          // http: / https:
  const host = u.hostname.toLowerCase();              // 已去除末尾点
  const port = u.port ? `:${u.port}` : '';
  const path = u.pathname.replace(/\/+$/, '') || '/'; // 去掉末尾斜杠
  return `${protocol}//${host}${port}${path}`;        // 忽略 query 与 hash
}
```

- 忽略 `www.` 前缀（`www.example.com` 与 `example.com` 视为同一网站）——该规则需在实现中显式测试，避免误合并不同业务站点；如评审认为风险高，可改为“完全按 host 判定”，见 18 节。
- 保留 query 之外的路径用于区分同域不同系统（如 `example.com/admin` 与 `example.com/portal`）。
- 地址保存时保留用户原始 URL（仅补齐协议、去首尾空白），判定时使用规范化键。

#### 8.6.2 合并算法

```ts
function mergePayload(current: VaultPayload, incoming: VaultPayload, plan: MergePlan): VaultPayload
```

步骤：

1. **映射分类与标签**：遍历导入数据的分类/标签，按规范化名称匹配当前库；未匹配则创建新条目（新 id），建立 `oldId → newId` 映射。
2. **映射图片**：按 SHA-256 匹配；缺失的图片加入当前库（沿用其哈希 id）。
3. **遍历导入网站**：
   - 无冲突 → 为新加入的站点与账号生成新 id（不沿用导入文件中的 id，避免碰撞），重映射分类/标签/图片后加入。
   - 有冲突 → 按 `plan.siteResolutions[siteKey]` 处理：
     - `keep-current`：跳过该网站（记录为“跳过”）。
     - `use-import`：用导入值覆盖名称、URL、图片、分类、标签、备注、收藏、置顶；账号按下述账号冲突规则合并；保留当前网站的 id 与创建时间。
     - `keep-both`：导入网站作为新站点加入，所有 id 重新生成，名称重复时追加“（导入）”后缀（仅当名称相同）。
4. **账号级冲突**（仅 `use-import` 或“新站点”场景需要）：
   - 对每个导入账号，按用户名/名称匹配覆盖站点内已有账号；
   - `keep-current`：保留现有账号；
   - `use-import`：用导入账号覆盖用户名、密码、备注、默认标记；
   - `keep-both`：新增账号（新 id，名称重复时追加“（导入）”）。
5. **默认账号唯一性**：合并后若出现多个默认账号，保留当前库的默认账号；当前无默认时采用导入的默认账号。
6. **元数据**：`revision + 1`，`updatedAt` 置为当前时间；`lastExportedAt` 取两者中较晚值。

`MergePlan` 结构：

```ts
interface MergePlan {
  strategy: 'overwrite' | 'merge';
  siteResolutions: Record<string /* canonicalUrlKey */, 'keep-current' | 'use-import' | 'keep-both'>;
  accountResolutions?: Record<string /* siteKey + '|' + accountKey */, 'keep-current' | 'use-import' | 'keep-both'>;
}
```

UI 提供“全部保留当前 / 全部使用导入 / 全部两者保留”批量按钮 + 逐项下拉，MVP 不做差异对比视图（第二阶段）。

#### 8.6.3 冲突展示信息

每个冲突项展示非敏感摘要：网站名称、域名、账号数量、更新时间；不展示密码、备注全文。账号冲突展示账号名称与用户名（用户名本身属于敏感数据，展示时默认部分打码，可点击查看）。

### 8.7 复制用户名 / 密码

1. 仅在解锁状态可用；锁定状态按钮禁用。
2. 渲染进程调用 `clipboard:copy({ value, kind })`。
3. 主进程：
   - 写入剪贴板；
   - 计算 `sha256(value)` 并记录 `copiedHash`、`copiedAt`；
   - 若 `clipboardClearSeconds > 0`，设置定时器；
   - 到时读取剪贴板，若当前文本哈希仍等于 `copiedHash` 则写入空字符串；若用户已复制其他内容则不动。
4. 锁定、退出应用时立即执行一次同样的“仅清自己的内容”逻辑。
5. 界面反馈：
   - “用户名已复制”；
   - “密码已复制，30 秒后自动清除”（秒数取设置值）；
   - 设置为“从不”时提示“剪贴板不会自动清除，请手动清理”。
6. 若系统剪贴板调用失败，提示风险，不静默失败。

已知限制：无法感知“其他程序读取了剪贴板”，也无法在所有情况下可靠清除（例如系统剪贴板历史）；设置页与帮助中如实说明。

### 8.8 打开网站

1. 渲染进程校验 URL 后调用 `shell:open-url`。
2. 主进程二次校验：仅 `http:` / `https:`，hostname 非空，长度 ≤ 2048，拒绝携带 `username:password@` 的 URL。
3. 调用 `shell.openExternal(url)` 使用系统默认浏览器打开。
4. 更新该网站的 `lastUsedAt`（触发一次防抖保存），刷新“最近使用”。
5. UI 文案仅说“已在浏览器中打开网站”，不得出现“已登录”“自动登录成功”等描述。
6. MVP 的“默认浏览器行为”固定为使用系统默认浏览器，不内置浏览器、不允许配置指定其他浏览器；如后续需要指定浏览器，再增加设置项。

### 8.9 快捷登录

基于需求 FR-019 与“首版打开网站并复制凭据”的产品决策，定义为：

- 网站有默认账号：点击“快捷登录” → 打开网站 + 复制默认账号的用户名（若该账号密码非空，再提供“复制密码”快捷按钮），提示“已打开网站并复制用户名，请手动粘贴登录”。
- 网站无默认账号：弹出账号选择列表 → 选择后执行同样的“打开 + 复制用户名”。
- 不自动提交表单，不尝试填充，不宣称已登录。

> 该交互语义需在第 18 节确认（是“打开 + 复制用户名”，还是“打开 + 复制用户名 + 密码”）。

### 8.10 删除确认

- 删除网站：弹窗明确显示“将删除该网站下的 N 个登录账号”，需二次确认；MVP 不做回收站（第二阶段）。
- 删除账号：弹窗显示账号名称，需二次确认。
- 删除分类：提示“该分类下的 N 个网站将变为未分类”。
- 删除标签：从所有网站移除该标签（不删除网站）。
- 以上操作均先更新内存 payload 再保存；保存失败时提示重试，避免“界面已删除、磁盘未更新”的隐性不一致。

### 8.11 修改主密码 / 导出密码后的行为

- 修改主密码成功后：当前会话保持解锁（DEK 未变），提示“主密码已更新，下次解锁请使用新密码”。
- 导出成功后：记录 `lastExportedAt`，备份提醒状态刷新。

### 8.12 文件损坏 / 外部修改处理

| 场景 | 行为 |
| --- | --- |
| 打开文件 Header 损坏 | 提示“文件已损坏或不是有效的密码库”，建议从 `.bak` 或导出文件恢复；不自动覆盖 |
| 密码错误 | 提示“密码错误或文件已损坏”，允许重试 |
| 保存时发现文件被外部修改 | 提示选择“重新加载（放弃当前修改）”或“覆盖保存”；不自动二选一 |
| 保存时文件被其他进程占用 | 提示“密码库正被其他程序使用，请关闭后重试”（`E_FILE_LOCKED`）；不写入、不改内存，用户可重试 |
| 保存写入失败（磁盘满/权限） | 保留原文件，提示重试；退出时二次提示未保存修改 |
| 导入失败 | 当前数据与文件均不变；显示具体错误（不包含敏感内容） |
| 迁移失败 | 原文件保持不变（含迁移中途失败）；保留迁移前加密备份；提示固定错误码 |

---

## 9. 主进程与渲染进程接口（IPC）

### 9.1 通用约定

- 所有接口返回统一包裹：

```ts
type Ok<T> = { ok: true; data: T };
type Err = { ok: false; error: { code: ErrorCode; message: string } };
type Result<T> = Ok<T> | Err;
```

- 所有入参在主进程用 zod 再校验一次（渲染进程不可信）。
- 只接受来自主窗口 `webContents.id` 的消息。
- 错误 `message` 面向用户、可本地化；不得包含密码、备注、完整凭据。
- 通道名统一 `domain:action`。

### 9.2 接口清单

| 通道 | 入参 | 返回 | 说明 |
| --- | --- | --- | --- |
| `app:bootstrap` | 无 | `{ settings, recentVaults, version, platform }` | 启动信息 |
| `dialog:pick-vault` | 无 | `{ path } \| null` | 打开文件对话框（.vault） |
| `dialog:pick-new-vault-path` | `{ defaultName }` | `{ path } \| null` | 保存位置对话框 |
| `dialog:pick-import-file` | 无 | `{ path } \| null` | 选择导入文件 |
| `vault:create` | `{ path, name, password, autoLockMinutes }` | `{ payload, meta }` | 创建并进入解锁态 |
| `vault:open` | `{ path }` | `{ meta, locked: true }` | 读取并校验 Header，进入锁定态 |
| `vault:unlock` | `{ password }` | `{ payload }` | 当前会话解锁 |
| `vault:get-session` | 无 | `{ status, filePath, vaultName? }` | 页面刷新后恢复状态 |
| `vault:save` | `{ payload }` | `{ savedAt, revision }` | 加密并原子保存 |
| `vault:lock` | `{ reason? }` | `{ ok }` | 立即锁定（内部会先由渲染进程 flush） |
| `vault:change-password` | `{ oldPassword, newPassword, payload }` | `{ savedAt }` | 重新包裹 DEK 并重写文件 |
| `vault:export` | `{ payload, targetPath, exportPassword }` | `{ exportedAt }` | 生成加密导出文件 |
| `vault:decrypt-import` | `{ path, password }` | `{ payload, stats }` | 解密导入文件（不落盘） |
| `vault:create-safety-backup` | 无 | `{ path } \| null` | 导入/主密码变更前备份 |
| `vault:close` | 无 | `{ ok }` | 关闭当前密码库，回到欢迎页 |
| `clipboard:copy` | `{ value, kind: 'password' \| 'username' }` | `{ clearAt: number \| null }` | 复制并安排清除 |
| `clipboard:clear` | 无 | `{ ok }` | 手动清除（仅当内容匹配） |
| `shell:open-url` | `{ url }` | `{ ok }` | 校验后调用系统浏览器 |
| `settings:get` | 无 | `{ settings }` | 应用级设置 |
| `settings:update` | `{ patch }` | `{ settings }` | 主题、启动行为、最近列表等 |
| `session:touch` | 无 | `{ ok }` | 活跃心跳（节流） |
| 事件 `vault:locked` | Main → Renderer | `{ reason }` | 已锁定 |
| 事件 `vault:lock-pending` | Main → Renderer | `{ deadline }` | 请立即保存并锁定 |
| 事件 `vault:save-error` | Main → Renderer | `{ code }` | 后台保存失败 |
| 事件 `clipboard:cleared` | Main → Renderer | `{ kind }` | 剪贴板已自动清除 |

### 9.3 preload 暴露示例

```ts
contextBridge.exposeInMainWorld('workbench', {
  vault: {
    create: (input: CreateVaultInput) => ipcRenderer.invoke('vault:create', input),
    open: (input: { path: string }) => ipcRenderer.invoke('vault:open', input),
    unlock: (input: { password: string }) => ipcRenderer.invoke('vault:unlock', input),
    save: (input: { payload: VaultPayload }) => ipcRenderer.invoke('vault:save', input),
    // ...
  },
  clipboard: {
    copy: (input: CopyInput) => ipcRenderer.invoke('clipboard:copy', input),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:update', patch),
  },
  shell: {
    openUrl: (url: string) => ipcRenderer.invoke('shell:open-url', { url }),
  },
  events: {
    onLocked: (cb: (e: { reason: string }) => void) => {
      const listener = (_: unknown, payload: { reason: string }) => cb(payload);
      ipcRenderer.on('vault:locked', listener);
      return () => ipcRenderer.removeListener('vault:locked', listener);
    },
  },
});
```

只暴露上面这组方法，不暴露 `ipcRenderer` 本身、`require`、`process` 等能力。

### 9.4 错误码

| 错误码 | 用户提示（示意） | 触发场景 |
| --- | --- | --- |
| `E_BAD_PASSWORD_OR_CORRUPT` | 密码错误或密码库文件已损坏 | 解包 DEK 或解密 payload 认证失败 |
| `E_FILE_NOT_FOUND` | 找不到密码库文件 | 路径不存在 |
| `E_FILE_CORRUPT` | 文件已损坏或不是有效的密码库 | Magic/Header/结构异常 |
| `E_UNSUPPORTED_VERSION` | 该文件由更高版本创建，请升级应用 | 版本高于当前实现 |
| `E_FILE_MODIFIED` | 密码库文件已被其他程序修改 | 保存前 mtime/size 变化 |
| `E_FILE_LOCKED` | 密码库正被其他程序使用，请关闭后重试 | 跨进程写入锁被占用或已过期未释放 |
| `E_SAVE_FAILED` | 保存失败，请重试 | 磁盘/权限/写入异常 |
| `E_LOCKED` | 密码库已锁定，请先解锁 | 锁定状态调用敏感操作 |
| `E_INVALID_INPUT` | 输入内容不符合要求 | zod 校验失败 |
| `E_INVALID_PAYLOAD` | 数据校验失败 | 引用/唯一性/上限校验失败 |
| `E_INVALID_URL` | 网站地址格式不正确 | URL 校验失败 |
| `E_IMAGE_UNSUPPORTED` | 不支持的图片格式 | MIME 不在白名单 |
| `E_IMAGE_TOO_LARGE` | 图片过大 | 单张或总量超限 |
| `E_EXPORT_FAILED` | 导出失败 | 写导出文件失败 |
| `E_IMPORT_FAILED` | 导入失败，当前密码库未改变 | 解密/结构/策略失败 |
| `E_IMPORT_SAME_VAULT` | 这是当前密码库自身的备份 | vaultId 相同且选择合并 |
| `E_CLIPBOARD_FAILED` | 无法访问系统剪贴板 | 剪贴板 API 失败 |
| `E_DIALOG_CANCELLED` | （不提示） | 用户取消对话框 |
| `E_INTERNAL` | 发生未知错误 | 兜底 |

### 9.5 IPC 安全约束

- `vault:save` 的 payload 必须经过完整 zod 校验与大小限制。
- 文件路径参数只能来自：系统对话框返回、最近列表（settings 中保存过的路径）、当前会话路径；不接受渲染进程任意构造的路径用于写入。UI 不应提供“手动输入路径”的入口。
- `shell:open-url` 只允许 http/https，不允许 `file:`、`javascript:`、`data:`、`mailto:` 等。
- 任何 IPC handler 捕获异常后统一转 `E_INTERNAL`，异常栈只写日志且经过脱敏，不回传给渲染进程。
- 生产环境不暴露 DevTools；不允许 `webview` 标签。

---

## 10. 前端设计

### 10.1 路由与页面

使用 `HashRouter`（`file://` 下无服务端回退问题）。

| 路由 | 页面 | 说明 |
| --- | --- | --- |
| `/` | 入口重定向 | 根据会话状态跳转欢迎页或主工作台 |
| `/welcome` | 欢迎页 | 创建密码库、打开密码库、最近密码库 |
| `/create` | 创建密码库 | 名称、主密码、确认、自动锁定、风险提示 |
| `/open` | 打开密码库 | 选择文件 + 输入密码 |
| `/vault` | 主工作台首页 | 搜索、收藏、最近使用、分类、网站卡片 |
| `/vault/site/:siteId` | 网站详情 | 账号列表、显示/复制、快捷登录、编辑/删除 |
| `/vault/settings` | 设置 | 应用设置、密码库设置、导入导出入口、备份状态 |
| `/locked` | 锁定页 | 遮罩式页面，输入主密码解锁 |

添加/编辑网站与账号使用右侧 Drawer（对应需求中的“添加网站页/编辑网站页”，以减少页面跳转）；导入导出使用 Dialog + 步骤条。

### 10.2 全局状态

| Store | 内容 |
| --- | --- |
| `sessionStore` | 会话状态（boot/creating/locked/unlocked）、文件路径、密码库名称、锁定原因 |
| `vaultStore` | `VaultPayload`、`dirty`、`lastSavedAt`、`revision`；所有数据变更 action；保存调度 |
| `uiStore` | 搜索关键词、分类/标签筛选、排序、弹窗开关、Toast、主题 |

数据变更统一走 action：`updateSite`、`addCredentialItem`、`removeCredentialItem`、`toggleFavorite`、`setPinned`、`updateSettings` 等；每次 action 后递增 revision 并调度保存（500ms 防抖）。

### 10.3 首页布局

```text
┌──────────────────────────────────────────────────────────────┐
│ [Logo] 密码库名称        [搜索框..................]  [锁定] [设置] │
├──────────────────────────────────────────────────────────────┤
│ 我的收藏（无收藏时不显示该区块）                                 │
│  [卡片] [卡片] [卡片]                                          │
│                                                              │
│ 最近使用（最近 6 个，无记录时不显示）                            │
│  [卡片] [卡片] [卡片] [卡片] [卡片] [卡片]                      │
│                                                              │
│ 分类：[全部] [办公] [财务] [客服] [运营] [开发] [邮箱] [其他] ...  │
│ 标签：[标签筛选 ▾]                                [+ 添加网站]  │
│                                                              │
│  [网站卡片] [网站卡片] [网站卡片] [网站卡片]                      │
└──────────────────────────────────────────────────────────────┘
```

排序规则：置顶优先 → 收藏优先 → `lastUsedAt` 降序 → `updatedAt` 降序。搜索时忽略置顶/收藏加权，按匹配度 + 名称字母序。

### 10.4 网站卡片

| 元素 | 内容 |
| --- | --- |
| 图片 | `imageId` 对应图片；无图时首字母头像 |
| 名称 | 网站名称 |
| 域名 | 规范化 host（含端口） |
| 分类/标签 | 分类 chip + 最多 2 个标签 + “+N” |
| 账号数量 | “3 个账号” |
| 收藏/置顶 | 星标、置顶图标，可直接切换 |
| 操作 | 主按钮“打开网站”；次按钮“详情”；溢出菜单：复制用户名、复制密码、快捷登录 |
| 密码 | 卡片上永不展示密码明文或掩码占位，避免误导 |

### 10.5 搜索

- 搜索范围（FR-014）：网站名称、网站地址、账号名称、用户名、分类名、标签名、网站备注、账号备注。
- **密码与主密码永不进入索引**。
- 实现：payload 变化时重建数组：

```ts
interface SearchEntry {
  siteId: string;
  normalized: string; // NFKC + 小写后的拼接文本
  accountId?: string;
  accountName?: string;
}
```

  每个网站一条站点级条目，账号另生成条目用于命中定位；查询时按空白拆分关键词，要求全部命中（AND），输入防抖 120ms。
- 命中账号时，结果仍展示为网站卡片，并标注“命中账号：xxx”。
- 结果为空时给出明确空态，不展示密码相关信息。

### 10.6 明文查阅与复制交互

- 账号行默认直接显示原文；用户可手动隐藏并恢复；切换路由、锁定立即隐藏。
- “显示密码”只在解锁状态下存在；锁定页没有任何账号数据，因此不存在“锁定后仍可显示”的路径。
- 复制按钮点击后 Toast 反馈，并显示剪贴板自动清除时间。
- 密码为空时显示“未设置密码”，复制按钮禁用，避免复制空字符串造成困惑。

### 10.7 表单与校验

- 创建密码库：主密码 ≥ 8 字符、两次一致、自动锁定必选（默认 15 分钟）；提交前展示不可恢复提示，用户勾选确认后创建。
- 网站表单：名称必填、URL 必填并即时校验；标签支持输入回车新增；图片上传即时预览并校验类型/大小。
- 账号表单：账号名称必填；用户名/密码允许为空；默认账号为单选开关。
- 所有校验在渲染层给出即时提示，主进程仍是权威校验方。

### 10.8 文案与产品边界

- “打开网站”统一提示“已在默认浏览器中打开”；禁止“自动登录成功”等表述。
- 导出/导入对话框常驻安全提示。
- 创建密码库、忘记主密码场景明确告知：没有备份则无法恢复。
- 图片上传处提示不要上传包含密码、验证码、身份证等敏感内容的截图。

### 10.9 主题与可访问性

- 主题提供浅色、深色、跟随系统三种模式；`system` 实时响应操作系统主题变化，无需重启。
- 用户偏好与生效主题分离：`data-theme` 保存偏好，`data-resolved-theme` 只取 `light` / `dark`；界面与原生界面共用同一解析结果。
- 原生界面（窗口背景、原生菜单、系统对话框）由主进程 `nativeTheme.themeSource` 驱动；启动时先应用原生主题再创建窗口，并设置与生效主题一致的窗口背景色，避免首帧白闪。
- 深色配色为暖炭底 + 提亮香槟金；`textInverse` 在深色下语义翻转为品牌底上的深墨文字。CSS 变量（`global.css` 深色块）与 Ant Design 主题 token（`tokens.ts`）成对维护，由测试做镜像校验。
- 深色下正文、次要文字、品牌色与成功/警告/错误/信息色相对其底色的对比度均 ≥ 4.5:1（WCAG AA），由单元测试固化。
- 主色调、间距、圆角走 Ant Design 主题 token，便于后续品牌化。
- 所有图标按钮提供 `aria-label`；密码显示/隐藏支持键盘操作；关键弹窗有明确焦点与 Esc 行为。

### 10.10 备份提醒

设置页与首页顶部展示备份状态，仅本地计算、不上传：

- 最近一次导出时间（`vault.lastExportedAt`）；
- 最近一次修改时间（`vault.updatedAt`）；
- 是否存在未备份修改：`updatedAt > lastExportedAt`（或从未导出）。

若存在未备份修改，且从未导出或距上次导出超过 7 天，首页显示可关闭的提醒条；提醒频率与开关属于应用设置。

---

## 11. 安全设计

### 11.1 Electron 加固清单

| 项 | 配置 |
| --- | --- |
| BrowserWindow | `contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`、`webSecurity: true`、`allowRunningInsecureContent: false` |
| preload | 只暴露 9.3 的窄接口，不暴露 Node 能力 |
| 导航 | `will-navigate` 一律阻止；`setWindowOpenHandler` 返回 `deny` |
| webview | 禁止 `<webview>`，`will-attach-webview` 阻断 |
| 权限 | `session.setPermissionRequestHandler` 全部拒绝（无摄像头、麦克风、通知、地理位置需求） |
| 远程内容 | 不加载任何 http(s) 资源；`connect-src 'none'` |
| DevTools | 生产环境禁用（`webPreferences.devTools: false`），无隐藏开启入口 |
| 单实例 | `app.requestSingleInstanceLock()`；二次启动聚焦已有窗口 |
| 菜单 | 精简应用菜单，去除 reload/devtools 等开发项 |
| 更新 | 首版无自动更新，避免引入网络与供应链面 |

### 11.2 CSP

`index.html` 中声明（生产环境同时由主进程在加载前校验 meta 存在）：

```html
<meta http-equiv="Content-Security-Policy" content="
  default-src 'self';
  script-src 'self';
  style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:;
  font-src 'self' data:;
  connect-src 'none';
  object-src 'none';
  base-uri 'none';
  form-action 'none';
  frame-ancestors 'none';
">
```

- Ant Design 运行时注入样式需要 `style-src 'unsafe-inline'`，不引入 `script-src 'unsafe-inline'` / `unsafe-eval`。
- 图片全部来自 payload 的 data URL，授权 `data:`；`blob:` 用于本地预览。

### 11.3 日志与错误信息

允许记录的字段：时间、级别、事件名、错误码、文件操作结果、数量统计（凭据数、账号项数）、应用版本、平台、堆栈（脱敏后）。

禁止记录：密码、主密码、导出密码、用户名、网站备注、账号备注、完整 URL（可记录 host）、图片内容、payload 任意片段。

实现约束：

- Logger 只接受结构化事件对象，调用处显式传字段；
- 序列化前对键名匹配 `/password|secret|token|credential|master/i` 的字段直接丢弃；
- 错误对象只记录 `name/code/message/stack`，且 message 经过白名单化（业务错误使用固定文案）；
- 日志文件位于 `%APPDATA%/KeyNest/logs/app.log`，单文件 2 MB 轮转 3 份。

### 11.4 网络隔离

- 主进程不发起任何 HTTP 请求；渲染进程 CSP `connect-src 'none'`。
- 无遥测、无崩溃上报、无在线字体/图标/CDN。
- 未来若要支持 favicon 抓取或在线更新，必须独立评审，并保证不上传密码库内容（当前设计默认不实现）。

### 11.5 剪贴板

见 8.7。补充：

- 仅清除“本应用最近一次写入且内容未被替换”的剪贴板；
- 清除失败或平台不支持读取剪贴板时，记录日志并提示用户；
- 锁定/退出时立即尝试清除密码类内容（用户名类是否也清除可配置，默认仅在到期时清除？——统一按“复制秘密”处理，用户名同样清除，避免泄露；见 18 节待确认）。

### 11.6 图片

见 6.4。补充：

- 图片只以 data URL 渲染，不通过文件路径引用，避免导出后失效（FR-008）。
- 导入时对 SVG 重新执行同样的内容校验，防止绕过前端校验直接构造文件。
- 上传提示图片来源风险（后台截图可能含验证码、个人信息）。

### 11.7 导出文件安全

- 导出必须解锁 + 重新输入导出密码（或主密码），不做“静默导出”。
- 导出对话框展示：文件包含全部密码与图片；即使加密也不要公开分享；建议保存到受控目录。
- 导出路径不能等于当前密码库路径，避免自覆盖。
- 明确提示导出密码无法找回，忘记后导出文件不可恢复。

### 11.8 主密码策略

- 至少 8 字符；建议 12 字符以上；允许任意字符（含中文、空格）。
- 提供本地强度提示（不阻断保存），强度算法在第二阶段接入 zxcvbn-ts（纯本地）。
- 创建时展示不可恢复警告，必须勾选确认。
- 不存储密码提示（hint），避免“提示即泄露”。

### 11.9 安全验收对照

- 磁盘上的 `.vault` 用十六进制/字符串搜索不到网站名、用户名、密码明文。
- 修改文件任意字节后打开失败，且原文件不被覆盖。
- 锁定后界面无账号数据、复制按钮不可用、剪贴板已清除。
- 日志与错误弹窗中无敏感字段。
- 无网络时全部核心功能可用。

### 11.10 内存清理的边界说明

- 锁定后主进程清零 DEK/KEK；渲染进程 reload 丢弃页面堆。
- V8 垃圾回收时机不可控，字符串副本可能短暂残留；这属于进程内存安全边界，文档与帮助中如实说明，不宣称“内存绝对零残留”。
- 不把敏感数据写入 localStorage、IndexedDB、sessionStorage、崩溃转储、系统通知。

---

## 12. 稳定性与容错

| 场景 | 处理 |
| --- | --- |
| 保存时断电/崩溃 | 临时文件未 rename，原文件保持完整；启动清理残留临时文件 |
| 磁盘空间不足 | 写临时文件失败 → 原文件不动 → 提示清理空间后重试 |
| 文件被外部程序修改 | 保存前 stat 检测 → 用户选择重新加载或覆盖 |
| 重复启动 | 单实例锁；二次启动聚焦原窗口 |
| 导入半途失败 | 先备份、后应用；失败不写主文件；内存 payload 不变 |
| 图片损坏/格式伪装 | MIME 与内容头校验；渲染失败显示占位图，不影响应用 |
| 密码库引用断裂（手工编辑） | 保存前校验引用；打开时容错展示（缺失分类显示“未分类”，缺失图片显示占位） |
| 设置文件损坏 | 使用默认设置并备份损坏文件，不阻塞启动 |
| 日志过大 | 单文件 2 MB 轮转保留 3 份 |

---

## 13. 性能设计

### 13.1 目标

| 指标 | 目标（500 条凭据 / 1,000 个账号项 / 20MB 图片） |
| --- | --- |
| 冷启动到欢迎页 | < 1.5s |
| 解锁（含 scrypt） | < 1s（KDF 250–600ms） |
| 首页首屏渲染 | < 500ms |
| 搜索响应 | < 50ms |
| 保存（20MB 密码库） | < 300ms |
| 锁定/解锁切换 | < 100ms（不含 KDF） |

### 13.2 措施

- **列表虚拟化**：网站卡片使用 `@tanstack/react-virtual`，超过 100 个卡片时只渲染可视区域。
- **搜索防抖 + 预索引**：payload 变化时重建搜索数组（O(n)），查询只做字符串包含判断；密码不参与索引。
- **防抖保存**：500ms 合并连续操作；图片上传等重型操作单独立即保存。
- **图片**：内容寻址去重；缩略图列表直接使用 data URL（< 2MB）；避免每次渲染重复解码可通过 `useMemo` 缓存。
- **避免全量 IPC 传输**：只在保存、导入、导出时传输完整 payload；常规 CRUD 均在渲染进程内存完成。
- **React 渲染**：卡片组件 `React.memo`；派生列表使用 selector + shallow 比较，避免无关更新。
- **gzip**：文本型 payload 压缩比高；图片本身已压缩，gzip 开销可接受。
- **主进程保存队列**：串行写入，避免并发 rename 竞争。

### 13.3 规模上限保护

- 单库 512 MB、图片单张 2 MB/总量 100 MB、网站 5,000、账号每站 200、标签每站 20。
- 超限时在 UI 提示并阻止保存，避免生成无法处理的文件；导入时超限直接拒绝。

---

## 14. 构建、打包与分发

### 14.1 构建命令（规划）

```powershell
npm install
npm run dev        # electron-vite 开发
npm run build      # 类型检查 + 产物构建
npm run dist       # electron-builder 打包 Windows
npm run test       # Vitest
npm run test:e2e   # Playwright + Electron
```

### 14.2 打包目标

| 目标 | 产物 | 用途 |
| --- | --- | --- |
| NSIS 安装包 | `KeyNest-Setup-x.y.z.exe` | 普通用户安装，开始菜单快捷方式 |
| Portable（zip/单 exe） | `KeyNest-Portable-x.y.z.exe` | 绿色免安装；数据目录跟随可执行文件旁的 `data/` |
| 解压目录 | `win-unpacked/` | 调试与内部分发 |

- `electron-builder` 启用 `asar` 打包，静态资源随包。
- 首版不启用自动更新；新版本通过替换安装包分发。
- 图标、应用名、版本号集中配置；产物文件名用英文，避免路径兼容问题（产品展示名为「钥匣 · KeyNest」）。

### 14.3 代码签名

- 首选购买代码签名证书，减少 SmartScreen 警告；若首版无证书，安装说明中如实提示“未知发布者”，并建议用户核对文件哈希。
- 不承诺“无警告安装”。

### 14.4 数据目录

| 模式 | 路径 |
| --- | --- |
| 安装版 | 密码库默认保存位置：`文档/KeyNest/`（用户可在创建时改选）；应用数据：`%APPDATA%/KeyNest/`（settings.json、logs、窗口状态） |
| 免安装版 | 检测 `PORTABLE_EXECUTABLE_DIR`，应用数据与默认密码库放在可执行文件旁 `data/`，便于整目录拷贝 |

- 最近密码库列表保存绝对路径；文件被移动后提示重新定位。
- 不在 `Program Files` 下写用户数据。

### 14.5 版本与升级兼容

- 安装包升级只覆盖程序文件，不动用户的 `.vault`、settings、日志。
- 升级后首次打开旧格式密码库：按 `schemaVersion` 迁移并保存；`containerVersion` 过高则提示升级应用。
- 卸载不删除用户密码库（由用户自行管理）；卸载程序明确提示。

---

## 15. 测试策略

### 15.1 测试层次

| 层次 | 工具 | 覆盖 |
| --- | --- | --- |
| 单元测试 | Vitest | crypto 容器、KDF、AAD、URL 规范化、合并算法、搜索、校验 schema、图片校验、剪贴板哈希逻辑 |
| 集成测试 | Vitest（Node） | 创建→保存→打开→修改主密码→导出→导入全链路；损坏文件；外部修改检测 |
| 组件测试 | Testing Library | 表单校验、密码显示/隐藏、复制反馈、锁定遮罩 |
| 端到端 | Playwright（Electron） | 首次创建、解锁、增删改网站/账号、搜索、收藏、复制、锁定、导入导出 |
| 手工验收 | 检查清单 | 对应需求第 11 节验收标准 + 安全清单 |

### 15.2 关键测试用例

| 编号 | 用例 | 期望 |
| --- | --- | --- |
| T01 | 创建密码库并重开 | 数据完整；错误密码无法解锁 |
| T02 | 篡改文件任意字节 | 打开失败；原文件不被覆盖 |
| T03 | 导出的文件以文本搜索 | 搜不到密码/用户名/网站名明文 |
| T04 | 完整导出→新库导入 | 网站、账号、密码、图片、分类、标签、收藏全部恢复 |
| T05 | 导入冲突三种策略 | 结果符合 8.6；默认账号唯一 |
| T06 | 自动锁定 | 到时锁定；敏感操作不可用；解锁后恢复 |
| T07 | 剪贴板自动清除 | 到期且内容未变时清空；用户已复制其他内容时不清空 |
| T08 | 损坏文件导入 | 当前密码库不变；原文件保留 |
| T09 | 搜索密码字段 | 不返回结果（密码不索引） |
| T10 | 非法 URL | 拒绝保存/打开；`javascript:` 等协议被拦截 |
| T11 | 超限图片 / 恶意 SVG | 拒绝入库；合法 SVG 正常显示 |
| T12 | 文件被外部修改后保存 | 提示冲突，不静默覆盖 |
| T13 | 锁定后内存状态 | 页面无账号数据；重新解锁需密码 |
| T14 | 无网络运行 | 全部核心功能正常 |

### 15.3 测试数据

- 使用生成的假数据（示例域名 `example.test`、随机密码），禁止在仓库与测试用例中出现真实凭据。
- 加密相关测试使用固定 salt/DEK 的测试向量验证字节级行为；同时保留随机 round-trip 测试。

---

## 16. 实施计划

| 里程碑 | 内容 | 交付物 | 预计工期（人日，示意） |
| --- | --- | --- | --- |
| M0 技术验证 | Electron 窗口安全基线、加密容器原型、免安装包验证 | 可运行的空白应用 + crypto spike 测试 | 2 |
| M1 框架与 IPC | 工程结构、preload API、错误包裹、日志、设置文件 | 可编译骨架 | 2 |
| M2 密码库生命周期 | 创建/打开/解锁/锁定/自动锁定/修改主密码/原子保存 | 欢迎页、创建页、锁定页 | 5 |
| M3 网站与账号 | 网站/账号 CRUD、图片、分类、标签、默认账号 | 主工作台 + 详情页 + 表单 | 6 |
| M4 搜索与首页 | 搜索索引、收藏、最近使用、分类/标签筛选、排序 | 首页完整交互 | 3 |
| M5 快捷操作 | 打开网站、复制用户名/密码、剪贴板清除、快捷登录 | 卡片/详情操作闭环 | 2 |
| M6 导入导出 | 加密导出、导入解密、覆盖/合并、冲突 UI、备份 | 导入导出流程 | 5 |
| M7 设置与提醒 | 应用设置、密码库设置、备份提醒 | 设置页 | 2 |
| M8 加固与交付 | CSP/导航拦截/脱敏、E2E、性能校验、打包 | 安装包 + 免安装包 + 测试报告 | 4 |

合计约 31 人日（不含评审、UI 设计与真机兼容性测试）。M0–M2 完成前不进入业务页面开发，确保加密与锁定的地基正确。

---

## 17. 需求追溯矩阵

| 需求 | 设计章节 | MVP | 说明 |
| --- | --- | --- | --- |
| FR-001 创建密码库 | 7.2 / 8.1 / 10.1 | ✅ | 名称、主密码、确认、自动锁定、不可恢复提示 |
| FR-002 打开密码库 | 7.3 / 8.12 | ✅ | 密码错误统一提示，不泄露细节 |
| FR-003 锁定密码库 | 7.4 / 11.10 | ✅ | 手动锁定；锁定后禁止敏感操作 |
| FR-004 自动锁定 | 7.4 | ✅ | 5/15/30/从不，默认 15 |
| FR-005 添加网站 | 6.2 / 10.7 | ✅ | 字段、URL 校验、内网/IP/端口 |
| FR-006 编辑网站 | 8.2 / 10.7 | ✅ | 不影响已有账号 |
| FR-007 删除网站 | 8.10 | ✅ | 二次确认；回收站为第二阶段 |
| FR-008 网站图片 | 6.4 / 8.3 | ✅ | 随库导入导出；默认头像不联网 |
| FR-009 分类与标签 | 6.3 / 10.3 | ✅ | 默认分类 + 自定义 |
| FR-010 添加登录账号 | 6.1 / 6.2 | ✅ | 多账号、字段完整 |
| FR-011 编辑删除账号 | 8.10 | ✅ | 删除二次确认 |
| FR-012 密码显示控制 | 10.6 / 7.7 | ✅ | 详情默认明文，可手动隐藏 |
| FR-013 密码强度提示 | 11.8 | 第二阶段 | MVP 仅长度校验 + 提示；zxcvbn 后续接入 |
| FR-014 全局搜索 | 10.5 | ✅ | 覆盖所有要求字段；密码不索引 |
| FR-015 收藏网站 | 10.3 | ✅ | 首页“我的收藏” |
| FR-016 打开网站 | 8.8 | ✅ | 默认浏览器；不宣称已登录 |
| FR-017 复制用户名 | 8.7 | ✅ | 短暂提示 |
| FR-018 复制密码 | 8.7 / 11.5 | ✅ | 解锁 + 主动触发 + 自动清除 |
| FR-019 默认登录账号 | 6.5 / 8.9 | ✅ | 无默认时弹出账号选择 |
| FR-020 加密导出 | 8.3 | ✅ | 独立 DEK、新 salt、位置选择 |
| FR-021 导入密码库 | 8.4 | ✅ | 格式/完整性/密码/版本校验 |
| FR-022 导入策略 | 8.4 / 8.5 / 8.6 | 部分 | 覆盖 + 合并为 MVP；选择性导入第二阶段 |
| FR-023 冲突处理 | 8.6 | ✅（基础） | 三种策略 + 批量；差异对比第二阶段 |
| FR-024 导入导出安全提示 | 11.7 / 10.8 | ✅ | 常驻提示文案 |
| FR-025 应用设置 | 7.4 / 8.8 / 14.4 | ✅ | 默认库、自动锁定、启动行为、剪贴板、主题、备份提醒；浏览器行为固定系统默认（D21） |
| FR-026 数据备份提示 | 8.3 / 10.3 | ✅（基础） | 最近导出时间、未备份修改提醒 |
| 需求 6.1 页面结构 | 10.1 | ✅ | 添加/编辑用 Drawer |
| 需求 7 安全要求 | 11 | ✅ | 全章节覆盖 |
| 需求 8 文件与数据 | 5 / 8.12 | ✅ | 格式版本、自包含、损坏不覆盖 |
| 需求 9 非功能 | 12 / 13 / 14 | ✅ | 离线、性能、稳定性、分发 |
| 需求 10.2 第二阶段 | 17 表 / 18 | 后续 | 回收站、撤销、强度、批量、差异、托盘等 |
| 需求 11 验收标准 | 15.2 | ✅ | 映射为 T01–T14 与手工清单 |

---

## 18. 待确认技术决策

以下决策会直接影响实现范围、文件格式或用户行为，建议在开发前确认。表中已给出推荐默认值，若未指定则按推荐值实施。

| 编号 | 决策点 | 推荐默认值 | 影响 |
| --- | --- | --- | --- |
| D1 | 桌面框架 | Electron + React + TS | 决定工程结构与打包方式；Tauri 可替换但需重写外壳 |
| D2 | 首版平台 | Windows 10/11 x64 | 是否本期增加 macOS 打包与适配 |
| D3 | 分发形态 | NSIS 安装包 + 免安装 exe 同时提供 | 是否只做其中一种 |
| D4 | 导入前提 | 必须先创建/打开一个密码库再导入 | 新电脑迁移需“新建空库 → 覆盖导入”；若要求“导入即建库”，需增加引导流程 |
| D5 | 导出密码 | 可选“自定义密码”或“重新输入主密码” | 若强制独立导出密码，导出流程增加一步；若允许直接复用主密码不重输，安全性下降 |
| D6 | 导出密钥 | 每次导出生成新 DEK | 若要求导出文件与主库共用 DEK，实现更简单但隔离性下降 |
| D7 | SVG 支持 | 支持但做内容黑名单校验 | 若评审认为风险不可接受，首版可只允许 PNG/JPEG/WEBP |
| D8 | 主密码规则 | 最少 8 字符，不强制复杂度 | 若需强制 12 字符/大小写数字符号，需改创建与改密校验 |
| D9 | 网站去重规则 | 规范化 URL，忽略 `www.` 前缀 | 若担心误合并，改为严格 host 比较 |
| D10 | 快捷登录语义 | 打开网站 + 复制默认账号用户名 | 另一种为同时复制密码；影响 UI 文案与用户预期 |
| D11 | 剪贴板范围 | 用户名与密码复制都纳入自动清除 | 若只清密码，需区分 kind |
| D12 | 自动锁定触发 | 应用内无操作计时，休眠/锁屏立即锁定 | 是否要求窗口失焦即锁定（更严格但影响多任务） |
| D13 | 默认自动锁定 | 15 分钟 | 需求建议值，可改 |
| D14 | 默认剪贴板清除 | 30 秒 | 可改 60 秒或从不（需风险提示） |
| D15 | 密码库默认位置 | 文档/KeyNest/<名称>.vault | 可改为应用数据目录 |
| D16 | 图片限制 | 单张 2 MB、总量 100 MB | 影响可用性与文件体积 |
| D17 | CSV 明文导入 | MVP 不做 | 若需要，需增加“导入后立即加密 + 明文文件处置提示” |
| D18 | 多密码库管理 | 支持打开任意 `.vault`，同一时间仅一个会话 | 若需要库列表/切换器，增加 UI 与最近列表 |
| D19 | 自动更新 | MVP 不做 | 后续引入网络行为需单独安全评审 |
| D20 | 主题 | 浅色 + 深色 + 跟随系统（2026-12-28 深色增量已交付） | 深色与原生界面共用同一解析结果 |
| D21 | 默认浏览器行为 | 固定使用系统默认浏览器 | 若需指定浏览器或内置浏览器，需增加设置与安全评审 |
| D22 | 网站分类数量 | 单选分类 + 多选标签 | 若需要多分类，需调整数据模型与筛选交互 |

另外，需求文档第 13 节列出的问题对应处理：

1. Windows/macOS：按 D2，首版仅 Windows。
2. 绿色免安装：按 D3，同时提供。
3. 独立导出密码：按 D5，可选。
4. CSV 导入：按 D17，首版不做。
5. 回收站：第二阶段。
6. 非密码凭据（Token/SSH 密钥）：MVP 不做，但当前数据模型可扩展 `type` 字段（需另行确认）。
7. 浏览器扩展：第二阶段独立项目。
8. 自定义主题/品牌：MVP 只做基础主题 token，品牌化后续。

---

## 19. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| 用户忘记主密码 | 数据不可恢复 | 创建时强提示；鼓励立即导出备份；不提供“后门恢复” |
| 弱主密码被离线爆破 | 密码库泄露 | scrypt 成本 + 强度提示；后续可加 Argon2id |
| 剪贴板清除不可靠 | 密码残留 | 到期校验哈希后清除；限定时间；明确提示风险 |
| 内存中明文残留 | 高级攻击可见 | 锁定 reload、及时隐藏、最小化明文生命周期；如实说明边界 |
| 文件被并发修改 | 数据覆盖 | 单实例 + mtime 检测 + 冲突提示 |
| 保存中断/磁盘故障 | 文件损坏 | 临时文件 + fsync + rename；`.bak`；导入前备份 |
| 大图片导致文件膨胀 | 性能/体积 | 数量与体积限制、内容去重、删除后清理 |
| 导入冲突逻辑复杂 | 数据错乱 | 纯函数合并 + 单元测试覆盖三种策略；先备份 |
| Electron 包体与 SmartScreen | 分发体验 | 代码签名（后续）；提供免安装包与哈希 |
| 恶意 SVG / 图片 | XSS/信息泄露 | 白名单 + 黑名单校验 + `<img>` 渲染 |
| 需求扩展压力（同步/协作） | 安全边界被破坏 | 守住第 2.3 节边界；任何改变安全边界的需求重新评审 |

---

## 20. 附录

### 20.1 默认配置

| 配置 | 默认值 |
| --- | --- |
| 自动锁定 | 15 分钟（创建时可选 5/15/30/从不） |
| 剪贴板自动清除 | 30 秒（可选 30/60/从不） |
| 启动行为 | 不自动打开上次密码库（可开启） |
| 主题 | 跟随系统 |
| 保存防抖 | 500ms |
| 活动心跳节流 | 5s |
| 锁定强制等待 | 2s |
| KDF | scrypt N=65536, r=8, p=1, dkLen=32 |
| 密码库扩展名 | `.vault` |
| 图片单张上限 | 2 MB |
| 图片总量上限 | 100 MB |

### 20.2 默认分类

办公、财务、客服、运营、开发、邮箱、其他。

### 20.3 应用级设置（settings.json）

```ts
interface AppSettings {
  theme: 'light' | 'dark' | 'system'; // 深色已启用；system 实时跟随系统
  homeViewMode: 'grid' | 'list'; // 首页视图偏好，重启后恢复
  openLastVaultOnStart: boolean;
  lastVaultPath: string | null;
  recentVaults: string[];
  windowBounds?: { width: number; height: number; x?: number; y?: number };
  backupReminderEnabled: boolean;
  autoBackupEnabled: boolean;
}
```

- 不含任何密码或业务数据。
- 损坏时备份为 `settings.json.corrupt-<时间戳>` 并重置默认值。

### 20.4 关键安全参考

- Electron Security Checklist（官方文档）
- OWASP Password Storage Cheat Sheet（scrypt 参数建议）
- NIST SP 800-63B（密码策略参考）

### 20.5 术语对应

| 术语 | 代码实体 |
| --- | --- |
| 密码库 | `.vault` 文件 + `VaultPayload` |
| 主密码 | 仅内存，不落盘 |
| 网站 | `Site` |
| 登录账号 | `CredentialItem` |
| 网站图片 | `ImageAsset` |
| 导出文件 | 同构容器，独立密码与 DEK |
| 锁定 | `SessionService.lock()`，清除 DEK |

---

---

## v0.2 需求修订：通用个人凭据（权威补充）

本文原有 1–20 节最初以网站为中心撰写，其中未被本节明确替换的 `Site`/`Account` 流程、网址去重和网站卡片描述属于 v0.1 遗留，不适用于 v0.2。发生冲突时，以本节和 `REQUIREMENTS.md` v0.2 为准。后续开发开始前应将本修订合并回相应章节，避免把旧流程误当成实现要求。

### 1. 业务模型替换

- 首页记录对象是 `Credential`（凭据），不是网站。
- `Account` 改称 `CredentialItem`（账号项）；一个凭据可含零项、一项或多项账号项。
- `VaultPayload.sites` 改为 `VaultPayload.credentials`，schemaVersion 升至 2。
- 凭据类型为 `website | email | game | software | bank-card | other`。
- `Credential.url` 是可空字符串；非空才做 HTTP/HTTPS 校验和“打开网址”操作。绝不能要求邮箱、游戏、银行卡等记录伪造 URL。
- `Credential.typeFields` 保存对应类型的业务字段，例如平台、银行名称、卡号、持卡人。PIN 与密码均按原始字符串保存，不能转换数字、丢掉前导零。
- 图片、分类、标签、收藏、备注属于凭据，不应要求存在网址。
- 类型切换若将丢弃字段，先展示字段清单并确认，取消则不改数据。

建议规范：

```ts
interface CredentialItem {
  id: string;
  name: string;            // 可选，如主号/备用号
  username: string;
  password: string;        // 密码、PIN 或秘密，原样字符串
  notes: string;
  isDefault: boolean;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}
interface Credential {
  id: string;
  name: string;
  type: 'website' | 'email' | 'game' | 'software' | 'bank-card' | 'other';
  url: string;             // 空值合法
  typeFields: Record<string, string>; // bankName/cardNumber/holder/platform 等
  imageId: string | null;
  categoryId: string | null;
  tagIds: string[];
  notes: string;
  favorite: boolean;
  pinned: boolean;
  items: CredentialItem[];
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  lastUsedAt: IsoDateTime | null;
}
```

### 2. 用户确认的密码显示行为

- 密码库解锁后，打开凭据详情，当前账号项的密码/PIN **立即以明文显示**，不需要点击“显示”。
- 新增/编辑凭据时，记录用密码/PIN 默认可见；用户可手动隐藏、再显示。
- 明文查看不改变存储策略：库主体、临时文件、备份与导出继续加密；主密码、导入/导出密码仍用遮挡输入框。
- 手动隐藏状态只控制当前项的视觉呈现，不受剪贴板清理倒计时影响；重新进入详情时默认明文。
- 首页卡片、收藏、最近使用、搜索结果、导入预览不渲染秘密、PIN、完整卡号或备注全文；卡号摘要最多末四位。
- 自动锁定、手动锁定、关闭密码库、系统锁屏/休眠：先遮挡页面，再清空明文状态，清除剪贴板中本应用仍持有的秘密。锁定页无凭据 payload；返回导航不能恢复旧明文。
- 这是对 v0.1 “默认掩码 + 30 秒自动隐藏”旧规则的明确替换。30 秒只用于剪贴板自动清理，不是详情明文显示时长。

### 3. 首页、搜索和操作

- 首页卡片显示类型、名称、图片、分类/标签和账号项数量；有网址可显示域名，没有网址显示平台/银行等类型摘要。
- 主操作为“查看详情”。只有 URL 非空且校验通过才显示“打开网站”；该操作只开系统浏览器，不自动复制或登录。
- 详情字段按类型呈现。银行卡可以只存别名和 PIN，不强制要求卡号、持卡人、用户名或网址；复制按钮按字段分别出现。
- 搜索支持名称、类型、网址、账号项名称、用户名/邮箱、平台/银行名称、分类、标签和备注；密码、PIN、卡号、持卡人和主密码不进索引。
- 合并不得只按 URL 决定凭据相同。URL 为空不阻断导入；不同类型同名不得静默合并。密码/PIN/卡号不得用于身份匹配或冲突去重，冲突必须由用户显式选择。

### 4. 数据迁移与验证

- v0.1 的网站结构迁移到 v0.2 `credentials`：每个 Site 成为 `type: 'website'` 的 Credential；其 `accounts[]` 转成 `items[]`；保留 URL、图片、分类、标签、收藏、时间、备注和原 ID；migration 必须可重复验证且失败时原文件不变。
- 所有新密码库使用 schemaVersion 2；旧版本只通过显式 migration 加载，不能把字段静默丢弃。
- 新增测试：无网址游戏/银行卡记录；无网址创建、搜索、编辑、删除、导出导入；PIN `001234` 往返原样；进入详情即明文；手动隐藏可恢复；剪贴板倒计时不改变详情显示；锁定不可经返回/复制绕过；列表、搜索和导入预览无秘密；不同类型同名不自动合并；错误类型切换确认取消后数据不变。
- 测试目标改用“500 条凭据 / 1,000 个账号项”；安全文件扫描验证 `.vault` 和临时文件中无密码、PIN、卡号明文。

### 5. schema 版本策略与迁移框架（v0.2.1 增量）

- 目标版本常量 `VAULT_TARGET_SCHEMA_VERSION = 4`，当前所有新建与写入的 payload 均为 4。
- payload 内的 `schemaVersion` 是唯一迁移判据；容器头不携带 payload 版本，避免头与载荷版本不一致。
- 迁移实现为 `src/shared/migrations/` 下的**纯函数**，通过注册表按 `fromVersion → toVersion` 逐级执行；
  迁移函数只做数据变换，不读文件、不加解密、不访问 Electron/Node API，可在 `src/shared/` 单测覆盖。
- 解锁流程改为：解密 payload → `JSON.parse` → 读取 `schemaVersion` → 逐级迁移 →
  `vaultPayloadSchema` 严格校验 → 返回 payload 与 `MigrationMeta`。
  版本检测**先于**严格校验，否则旧版本文件会先以 `E_INVALID_PAYLOAD` 失败而无法迁移。
- 版本判定：缺失 `schemaVersion` → `E_FILE_CORRUPT`；高于目标版本 → `E_UNSUPPORTED_VERSION`；
  等于目标版本 → 不迁移；迁移后仍不合法 → 对应错误码。
- 迁移幂等：迁移函数重复执行结果一致；无注册迁移却需要升级时返回错误而非静默通过。
- 迁移元数据 `{ performed, fromVersion, toVersion }` 随 `UnlockResult` 返回渲染进程，迁移结果可观测；
  只读路径（改密验证、导出、导入解密）传 `migrate: false`，不产生写盘副作用。
- 迁移写回：解锁时若发生迁移，先创建 `pre-migration` 加密备份，再以当前 DEK 原子写回新格式；
  备份失败即中止迁移，原文件保持不变。迁移失败不写盘。
- 本次增量不改变 KDF、AEAD、密钥层级、AAD、nonce 规则与容器字节布局；`schemaVersion` 保持 4。
- 内置迁移：`src/shared/migrations/builtin.ts` 登记 `2 → 3`（`migrateV2ToV3`，只为缺少
  `passwordHistory` 的账号项补空数组）与 `3 → 4`（`migrateV3ToV4`，只为缺少 `trash` 的
  payload 补空数组），两者都幂等；`index.ts` 在模块加载时注册，`resetMigrationsForTests()`
  清空后重新登记内置迁移，避免测试顺序影响产品迁移。

### 6. 跨进程写入一致性（文件锁）

- 锁文件：与密码库同目录的 `<vault>.lock`，内容为 `{ pid, createdAt }`，通过 `fs.open(path, 'wx')`
  独占创建；同一路径大小写归一（Windows 下小写化）。
- 获取失败判定为“已被占用”：读取锁内 PID，进程存活且未超过过期阈值（默认 10 分钟）→ 返回
  `E_FILE_LOCKED`；PID 已不存在或锁文件过旧 → 视为陈旧锁，删除后重试一次。
- 释放：仅删除本进程创建的锁文件；重复释放为幂等空操作。
- 同进程可重入：会话级持有锁期间，保存/改密等写入路径再次获取同一把锁按引用计数放行，
  避免自锁；计数归零才真正删除锁文件。
- 加锁范围：
  - 会话级：`SessionService.unlock` 成功后持有，直到 `lock`/`close`/`dispose`（含退出）释放；
    创建密码库时同样持有，失败即释放。
  - 写入级：`writeFileAtomic`（保存、改密、迁移写回、创建）与 `rekeyVaultFile` 内部再次获取锁，
    冲突时向上抛出 `E_FILE_LOCKED`，不写盘、不改内存。
- 锁与外部修改检测协同：`E_FILE_MODIFIED`（内容被改动）与 `E_FILE_LOCKED`（被占用）是两种独立错误，
  分别提示；加锁不替代 mtime/size 快照比对。
- 退出路径：`app` 的 `before-quit` 与 `SessionService.dispose` 均释放锁，避免残留锁文件阻塞下次启动。

### 7. 密码生成器（v0.2.1 增量）

- 生成规则是 `src/shared/password-generator.ts` 纯函数，随机源以参数注入；主进程传 Node 官方
  `crypto.randomInt`，测试传确定性序列。渲染进程不持有随机数实现，`src/shared/` 不引入 Node。
- 字符集固定为常量：小写 `a-z`、大写 `A-Z`、数字 `0-9`、符号 `!@#$%^&*()-_=+[]{};:,.?`
  （不含引号、反斜杠、反引号、斜杠、尖括号、空格与管道符）。长度 8–128，默认 20。
- 易混淆字符集为 `O0oIl1`；开启排除后，过滤后为空的字符集被忽略，全部为空返回 `E_INVALID_INPUT`。
- 生成顺序：先为每个选中字符集各取一个字符，再从合并字符池补齐剩余长度，最后 Fisher–Yates 打乱。
  这样同时满足「长度精确」与「每个选中字符集至少一个代表」，且不需要重试循环。
- 无偏采样：字符选取使用 `randomInt(0, n)`，不使用取模截断，也不使用 `Math.random`。
- IPC 通道 `password:generate` 属于 `password:` 域；主进程 zod 二次校验选项，并要求会话处于解锁态，
  锁定或未解锁时返回 `E_LOCKED`（与 `clipboard:copy`、`shell:open-url` 的拒绝规则一致）。
- 生成器不写库、不自动保存、不落日志：生成路径不接触密码库文件、DEK/KEK 与日志服务；
  生成结果只存在于渲染进程组件内存，面板关闭或会话锁定时卸载并清空。
- 生成选项为会话内状态，不写入 `settings.json`；「填入」只改表单草稿，覆盖非空密码框前二次确认。
- 复制复用 `clipboard:copy`，因此自动清除、锁定清理与 `clipboard:cleared` 广播全部沿用既有实现。
- 本增量不改变 payload schema、KDF、AEAD、密钥层级、AAD、nonce 规则与容器格式。

### 8. 本地安全检测（v0.2.1 增量）

- 检测是 `src/shared/security-audit.ts` 纯函数 `auditPayload(payload, now)`：输入当前 payload 与
  毫秒时间戳，输出 `SecurityRisk[]` 与 `Record<SecurityRiskKind, number>` 分类计数。
  `now` 由调用方注入，测试可用固定时间断言 179/180 天边界。
- 四项规则：
  - 弱密码：`item.password` 长度 < 12，或只含数字，或只含字母。
  - 重复密码：按明文密码分组，组内条目 ≥ 2 时组内每一项都标记；一次遍历 O(n)，不两两比较。
  - 长期未更新：`now - Date.parse(item.updatedAt) >= 180 天`；解析失败或未来时间戳不标记。
  - 资料不完整：无账号项（凭据级，`itemId` 为 `null`）、用户名为空、密码为空。
- PIN 口径：银行卡的 PIN 与密码共用 `item.password`，按 `credential.type === 'bank-card'` 区分。
  PIN 只做空值判定（计入资料不完整），**不参与**弱密码、重复密码与长期未更新判定，避免 6 位
  PIN 被大面积标红。
- 空密码只计入「资料不完整」，不重复计入弱密码与长期未更新。
- 缺少网址不判为风险：v0.2 规定 `Credential.url` 可空合法，不得要求用户伪造网址。
- 只列风险项与数量，**不计算评分、百分比或高/中/低等级**；同一账号项命中多个类型时分别计数。
- 检测完全本地：不发起网络请求、不写日志、不持久化结果、不读 `localStorage`/`indexedDB`。
  检测结果只含凭据名称、账号项名称与风险原因，不含密码或 PIN 原文。
- 页面：`SecurityAuditPage` 走 `/vault/security`，侧边栏加入口；结果用 `useMemo` 依赖 payload，
  行列表用 `@tanstack/react-virtual` 虚拟化，点击风险项跳转 `/vault/credentials/<id>`。
- 阈值 12 位与 180 天是导出常量，尚未做成可配置项。
- 本增量不改变 payload schema、KDF、AEAD、密钥层级、AAD、nonce 规则与容器格式。

### 9. 密码历史（v0.2.1 增量）

- 数据结构：`CredentialItem.passwordHistory: PasswordHistoryEntry[]`，条目为
  `{ id, value, changedAt }`；`id` 用于恢复定位，`changedAt` 是旧值被替换的时间（不是旧值创建时间）。
  数组按时间倒序，`[0]` 最新；每项最多 10 条（`PASSWORD_HISTORY_LIMIT`），超出裁掉最旧一条。
- payload `schemaVersion` 2 → 3：`credentialItemSchema` 增加 `passwordHistory`（上限 10），
  `vaultPayloadSchema.schemaVersion` 改为 `z.literal(3)`；`VAULT_SCHEMA_VERSION` 与
  `VAULT_TARGET_SCHEMA_VERSION` 同步为 3。
- 迁移 2→3 只做补字段：`migrateV2ToV3` 为缺少 `passwordHistory` 的账号项补 `[]`，已有数组原样保留，
  非对象/缺 `credentials` 的输入原样返回交给目标 schema 判定；幂等。旧文件解锁时走既有
  `pre-migration` 备份 + 原子写回；回滚后 3 版本文件会被 2 版本代码判为 `E_UNSUPPORTED_VERSION`。
- 规则集中：`src/shared/password-history.ts` 纯函数
  - `appendPasswordHistory(entries, previousPassword, changedAt, createId)`：空旧值原样返回，
    否则把新条目插到头部并裁到 10 条；不去重（历史是变更流水）。
  - `restorePasswordHistory(entries, entryId, currentPassword, changedAt, createId)`：找不到返回
    `null`；否则移除该条，把原当前密码（非空时）作为最新一条追加，返回新当前密码与历史。
  - `shouldRecordPasswordHistory(previous, next, isBankCard)`：银行卡 PIN 不记、空旧值不记、
    新旧相同不记。
  - `createId` 由调用方注入，`src/shared/` 不依赖随机数实现，测试可断言。
- 三条记录路径行为一致：
  1. 表单保存：`vault-store.updateCredential` 对比旧 payload 中同 id 凭据的账号项密码，
     满足 `shouldRecordPasswordHistory` 时追加历史；新建凭据（`addCredential`）不产生历史。
  2. 导入覆盖：`merge.ts` 的 `mergeCredential` 在 `use-import` 分支用同一判定追加旧值；
     新增账号项保留导入历史并裁到 10 条。
  3. 历史恢复：`vault-store.restoreItemPassword(credentialId, itemId, entryId)` 调用
     `restorePasswordHistory`，走既有防抖保存链路。
- 界面：`CredentialDetailPage` 的每个账号项下渲染 `PasswordHistoryPanel`，仅在
  `passwordHistory.length > 0` 时出现；按时间倒序展示本地时间与明文密码，提供「复制」
  （复用 `clipboard:copy`，`kind: 'password'`，沿用自动清除与锁定清理）与「恢复」
  （`Modal.confirm` 二次确认）；超过 5 条折叠为「展开全部」。
- PIN 口径：银行卡 PIN 不记录历史，因此银行卡凭据不会渲染历史面板；主密码历史不在范围内。
- 删除语义：历史随账号项存储，删除账号项或凭据时随之消失，不需要额外清理；2d 回收站阶段
  会把含历史的凭据快照存入回收站，本增量不预留特殊字段。
- 安全：历史值明文只存在于加密 payload 与解锁后的内存中，随锁定/关闭清空；不写日志、
  不进设置文件、不发起网络请求、不持久化到 `localStorage`/`indexedDB`。
- 本增量不改变 KDF、AEAD、密钥层级、AAD、nonce 规则与容器格式，不新增 IPC 通道。

### 10. 回收站（v0.2.1 增量）

- 数据结构：payload 顶层 `trash: TrashEntry[]`，条目为 `{ id, credential, deletedAt }`。
  `id` 是回收站条目 id（与 `credential.id` 分开，恢复换 id 时条目 id 不变），
  `credential` 是完整凭据快照（含账号项、密码历史、备注、图片引用），`deletedAt` 是删除时间。
- payload `schemaVersion` 3 → 4：`vaultPayloadSchema` 增加 `trash`（上限 5000），
  `schemaVersion` 改为 `z.literal(4)`；`VAULT_SCHEMA_VERSION` 与 `VAULT_TARGET_SCHEMA_VERSION`
  同步为 4。
- 迁移 3→4 只做补字段：`migrateV3ToV4` 为缺少 `trash` 的 payload 补 `[]`，已有数组原样保留，
  非对象输入原样返回交给目标 schema 判定；幂等。旧文件解锁时走既有 `pre-migration` 备份 +
  原子写回；回滚后 4 版本文件会被 3 版本代码判为 `E_UNSUPPORTED_VERSION`。
- 删除语义：`vault-store.deleteCredential` 把凭据从 `credentials` 搬到 `trash` 头部
  （`deletedAt = nowIso()`），而不是移除；回收站满 5000 条时返回 `false` 且不改数据，
  详情页提示「回收站已满，请先清理回收站再删除」。
- 恢复语义：`restoreTrashEntry` 取出条目后——同 id 已存在则给凭据生成新 id；原分类已删除
  置 `categoryId = null`；原标签已删除则过滤掉；然后从 `trash` 移除并追加到 `credentials`。
- 永久删除：`purgeTrashEntry` 移除单条，`emptyTrash` 清空；两者都走 `pruneUnusedImages`，
  因此只有永久删除后，凭据的图片引用才重新参与「未引用即清理」。
- 图片引用：`pruneUnusedImages` 的引用扫描同时纳入 `payload.trash[].credential`，
  否则删除凭据会立刻清掉它的图片，恢复时图片已丢失。
- 隔离：回收站中的凭据不出现在首页、搜索结果、最近使用与安全检测中（它们已不在
  `credentials` 数组内）；回收站页面只展示凭据名称、删除时间与账号项数量，不展示密码、
  PIN、卡号或备注全文，也不引用 `passwordHistory`。
- 导出/导入：导出前剥离 `trash`（`transfer.ts` 用 `{ ...payload, trash: [] }`）；导入返回前
  剥离 `trash`；`merge.ts` 的 `mergePayload` 与 `applyOverwrite` 保留当前 `trash`、忽略传入
  payload 的 `trash`，避免已删除数据随导入扩散。
- 清理策略：完全不自动清理，只能由用户手动恢复或永久删除；上限 5000 条是防止 payload
  无界增长的安全边界，不是业务规则。
- 界面：`TrashPage` 走 `/vault/trash`，侧边栏加入口；列表按 `deletedAt` 倒序，恢复直接执行，
  永久删除与清空回收站走 `Modal.confirm` 二次确认；空回收站展示空状态与返回工作台入口。
- 安全：回收站内容明文只存在于加密 payload 与解锁后的内存中，随锁定/关闭清空；不写日志、
  不进设置文件、不发起网络请求、不持久化到 `localStorage`/`indexedDB`。
- 本增量不改变 KDF、AEAD、密钥层级、AAD、nonce 规则与容器格式，不新增 IPC 通道。

### 11. 备份中心（v0.2.1 增量）

- 备份定义：备份中心备份是**当前 `.vault` 文件的原始加密字节副本**，由 `fs.copyFile` 生成，
  不解密、不改写、不写回 payload，因此不会触发保存链路或再次触发自动备份。
  安全备份（`pre-import`/`pre-rekey`/`pre-migration`/`pre-restore`）与 `.bak` 兜底机制保持不变。
- 命名与位置：备份与密码库同目录，文件名为 `<库名>.backup-<yyyyMMddHHmmssSSS>.vault`，
  时间戳取本地时间；`assertBackupPath` 要求路径与当前会话密码库同目录且文件名匹配该模式，
  否则返回 `E_INVALID_INPUT`，渲染进程无法读取任意路径。
- 保留策略：每个密码库最多保留 5 份（`VAULT_BACKUP_KEEP`），`createBackup` 生成后按文件名
  排序删除最旧的超出部分；单份大小受 `VAULT_MAX_BYTES`（512 MiB）约束。
- 自动备份：主进程 `AutoBackupScheduler` 在 `vault:save` 成功后以 5 分钟防抖调度，
  触发时若 `autoBackupEnabled` 开启、会话仍为 `unlocked` 且路径未变则生成一份备份；
  锁定、关闭或退出时 `cancel`/`dispose` 清除定时器。调度器放在主进程，渲染进程刷新不会丢计时。
- 验证：`verifyBackup` 先做路径校验，再 `unlockVaultFile(path, password, undefined, { migrate: false })`
  复用容器解析、AEAD 认证与 `vaultPayloadSchema` 校验，返回 `{ createdAt, stats }` 并清零 DEK；
  只读路径不写盘。失败原样返回 `E_BAD_PASSWORD_OR_CORRUPT` / `E_UNSUPPORTED_VERSION` /
  `E_FILE_CORRUPT`。
- 恢复：`restoreBackup` 分五步——验证备份 → `createSafetyBackup(vaultPath, 'pre-restore')`
  → 读取备份字节 → `writeFileAtomic` 原子替换当前密码库 → `session.reloadAfterRestore(password)`
  重新解锁并 `applyUnlocked`。重新解锁失败时把 `pre-restore` 备份原子写回，保证原库可用；
  恢复结果额外返回恢复后的 payload，渲染层用 `applyImportedPayload` 刷新界面。
- 设置项：`AppSettings.autoBackupEnabled` 默认 `true`，写入 `settings.json`；
  `appSettingsSchema`、`appSettingsFieldSchemas`、`settingsPatchSchema` 与
  `SETTINGS_FIELDS` 同步，读取时字段缺失或损坏回退默认值，不提升 `SETTINGS_VERSION`。
  该设置不含备份路径、密码或任何凭据内容。
- IPC：新增 `backup:list`（锁定态返回空数组）、`backup:create`、`backup:verify`、
  `backup:restore` 四个通道，全部返回 `Result<T>`，主进程用 `backupPathInputSchema` 二次校验。
  类型定义在 `src/shared/types/backup.ts`，避免 `src/shared` 反向依赖 `src/main`。
- 界面：`BackupPage` 走 `/vault/backup`，侧边栏加入口；列表按时间倒序展示备份时间、
  文件大小与校验状态（未校验/已通过/校验失败），每行提供「验证」与「恢复」；
  验证弹窗输入主密码后展示内容统计，恢复弹窗先验证再二次确认，成功后刷新列表与 payload。
  页面只展示时间、大小与统计，不展示凭据内容、密码、PIN、卡号或备注。
- 边界：首页备份提醒仍按「最近加密导出」计算，不因本地备份而改变语义；
  永久删除凭据不会清理历史备份；本增量不改变 KDF、AEAD、密钥层级、AAD、nonce 规则与容器格式。

### 12. 浏览器桥接（v0.2.1 增量）

- 进程模型：Chrome/Edge 的 Native Messaging manifest 只有 `path`，没有参数或环境变量字段，
  因此 host 复用主程序可执行文件。入口在创建窗口、申请单实例锁之前判断
  `fs.fstatSync(0)` 与 `fs.fstatSync(1)` 的 `mode` 是否为 `S_IFIFO`：Chrome 启动 host 时
  stdin/stdout 都是管道，用户双击启动时是 NULL 或控制台。host 模式不申请单实例锁、
  不创建窗口、不加载渲染进程。
  注意：Windows 上 Node 的 `Stats.isFIFO()` 对管道返回 `false`（`mode` 仍是 `0o010000`），
  必须按 `mode & 0o170000 === 0o010000` 判定。
- stdout 对齐：Electron 在 Windows 上启动时会先向 stdout 写 2 字节的 `\r\n`（早于任何应用代码），
  而 Chrome 把 host stdout 的前 4 字节当作消息长度。host 启动后先补发一条 2573 字节的空消息，
  使 Chrome 的首次读取正好消费掉这 2 字节偏移，之后的帧恢复对齐。
- 本机 IPC：host 与主实例之间使用 Windows 命名管道 `\\.\pipe\keynest-<randomUUID>`，
  帧格式与 stdio 一致（4 字节**小端**长度 + UTF-8 JSON；长度字段按 Chrome 的本地字节序解析，
  Windows 为小端，大端会导致 Chrome 读到错误长度并断开通道）。主实例启动时把
  `{ pipeName, protocolVersion, pid }` 写入 `<userData>/bridge.json`（仅当前用户可读），退出时删除；
  host 读取该文件连接管道。管道名随机，避免本机其他进程探测。
- 协议：`protocolVersion = 1`，请求 `{ protocolVersion, requestId, type, payload }`，
  响应 `{ protocolVersion, requestId, ok, data | error }`。只读消息为
  `PING`、`GET_VAULT_STATUS`、`GET_MATCHES`、`GET_FILL_DATA`；写操作留到后续阶段。
  错误码为 `E_PROTOCOL_VERSION`、`E_UNKNOWN_TYPE`、`E_INVALID_MESSAGE`、`E_MESSAGE_TOO_LARGE`、
  `E_RATE_LIMITED`、`E_TIMEOUT`、`E_LOCKED`、`E_NOT_FOUND`、`E_APP_NOT_RUNNING`，只回传固定文案。
- 返回字段：`GET_MATCHES` 只返回凭据 id、名称、类型、默认账号项用户名与账号项数量；
  `GET_FILL_DATA` 只返回用户名与密码；`GET_VAULT_STATUS` 不含文件路径。匹配在主实例内完成
  （payload 只在主实例），host 不持有 payload、不缓存明文。
- 站点匹配：`src/shared/site-matching.ts` 纯函数。`parseOrigin` 只接受 `http`/`https` 且拒绝路径、
  查询、片段与内嵌凭据；`normalizeHostname` 小写、去末尾点、IDN 转 ASCII（依赖全局 WHATWG `URL`，
  `src/shared` 不引入 Node API）；匹配规则为 scheme 相等 + hostname 精确相等 + 有效端口相等
  （`http`=80、`https`=443），不使用 `endsWith`、不做子域继承。HTTP 来源可匹配同 scheme 凭据，
  跨 scheme 不匹配以避免降级填充。
- 来源白名单：manifest 的 `allowed_origins` 只列正式扩展 ID（`chrome-extension://<32 位 a-p>`），
  拒绝 `*` 与非扩展 ID。阶段 4 `BRIDGE_ALLOWED_ORIGINS` 为空数组（扩展尚不存在），
  阶段 5 填入正式 ID。host 不把消息中自带的来源声明当作授权依据。
- 消息校验：单条消息 ≤ 64 KiB、每秒 ≤ 30 条、等待主实例响应 ≤ 5 秒；超限、超频或超时返回固定错误，
  不返回部分数据、不中断 host 进程。
- 锁定门禁：`GET_MATCHES` 与 `GET_FILL_DATA` 在会话非 `unlocked` 时返回 `E_LOCKED`；
  锁定或关闭后主实例关闭管道，host 后续请求返回 `E_APP_NOT_RUNNING`。
- 安装与卸载：应用启动时（仅打包环境）按当前安装位置生成
  `<userData>/bridge/com.keynest.app.bridge.json`，并注册
  `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.keynest.app.bridge` 与
  `HKCU\Software\Microsoft\Edge\NativeMessagingHosts\com.keynest.app.bridge`；
  卸载时 NSIS 的 `customUnInit` 只删除这两个注册表项，不删除 vault、设置或备份。
  注册失败不影响桌面密码管理核心功能。
- 安全边界：桥接链路完全在本机运行，不发起网络请求、不上传、不写日志；
  日志只记录事件类型、错误码与耗时，不记录 origin、凭据 id 或任何凭据字段。
- 边界：阶段 4 不包含浏览器扩展本体、不包含写操作、不包含 TOTP 与自动填充脚本注入；
  端到端 headed browser 验收在阶段 5。本增量不改变 KDF、AEAD、密钥层级、AAD、nonce 规则与容器格式。

### 13. 移除分类（未发布增量）

- 凭据只用标签组织，不再有分类。`Category`、`Credential.categoryId`、`VaultPayload.categories`
  与预置的 7 个内置分类（办公 / 财务 / 客服 / 运营 / 开发 / 邮箱 / 其他）全部删除。
- `payload.schemaVersion` 升至 5；`v4 → v5` 迁移丢弃 `categories` 与凭据、回收站条目上的
  `categoryId`，不转成标签。迁移幂等，重复执行结果一致。
- 侧栏「分类与标签」改名「标签管理」，只保留标签的新增 / 重命名 / 删除。
- 首页移除「全部分类」筛选与卡片上的分类 chip；搜索索引不再包含分类名。
- CSV 导入忽略 Chrome / Edge / Firefox 的「文件夹 / 集合」列，不产生分类或标签。
- 覆盖导入与合并导入不再处理分类；`payload-integrity` 不再校验分类引用与分类重名。

**文档结束**
