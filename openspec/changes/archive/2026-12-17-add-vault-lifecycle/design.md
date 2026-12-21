# Design

## Context

见 `proposal.md` 的 Why。当前仓库已完成 Electron + React + TypeScript 框架骨架：主进程安全壳、preload 窄接口、`Result<T>` 错误契约、共享类型与占位页面均已就绪，但所有 `services/`、`shared/url.ts` 等仍是空边界。本变更实现其中密码库生命周期所需的加密、文件、会话、IPC 与最小界面，不触碰凭据、搜索、导入导出等后续能力。

权威约束来自 `REQUIREMENTS.md` v0.2、`TECHNICAL_DESIGN.md` §5/§7/§9/§11 与文末 v0.2 修订节。

## Goals / Non-Goals

**Goals:**

- 提供可创建、打开、解锁、保存、锁定、关闭的 `.vault` 密码库最小闭环。
- 磁盘上的业务数据始终加密；错误密码、篡改、损坏均安全失败。
- 原子保存不破坏旧文件，并检测外部修改。
- 会话密钥只存在于主进程；锁定后界面无数据残留。
- 建立可复用的加密、文件、会话模块及对应测试基线。

**Non-Goals:**

- 凭据 CRUD、图片、分类/标签管理、搜索、收藏、最近使用。
- 导入导出、修改主密码、自动备份/`.bak`、剪贴板清理、设置页完整功能。
- 浏览器扩展、自动填充、任何联网行为。
- v0.1 `sites/accounts` 迁移（当前新库统一 `schemaVersion = 2`）。

## Decisions

### 1. 容器字节布局与版本

采用 `TECHNICAL_DESIGN.md` §5.2 的布局：

```text
Magic "PWVB"            4 bytes
containerVersion        2 bytes uint16 BE（当前 1）
headerLength            4 bytes uint32 BE（≤ 64 KB）
Header JSON             headerLength bytes UTF-8
Payload ciphertext      剩余字节（AES-GCM 密文 + 16B tag）
```

- 读取时先 `stat` 限制总大小（≤ 512 MB），再解析前 10 字节。
- `containerVersion` 同时在二进制头和 Header 中，二者必须一致。
- `schemaVersion` 只存在于 payload 内；新库固定 2，高于当前实现拒绝。
- Header 只放技术参数和随机标识，不放名称、账号、备注等业务数据。

替代方案：整文件 JSON + Base64（实现简单但体积膨胀、流式处理差）；未采用。

### 2. 密钥层级与加密参数

```text
主密码 --scrypt(salt, N=65536, r=8, p=1)--> KEK(32B)
KEK --AES-256-GCM(wrapAAD)--> wrappedDek
DEK(32B 随机) --AES-256-GCM(payloadAAD)--> payload 密文
```

- `scrypt` 显式传 `maxmem: 128 * 1024 * 1024`，否则 Node 默认 32 MiB 会抛错。
- `salt` 16 字节随机；`DEK` 32 字节随机；GCM nonce 12 字节随机。
- payload 明文：canonical JSON → gzip(level 6)。
- `payloadAAD = Magic || containerVersionBytes || HeaderRawBytes`。
- `wrapAAD = canonicalJson({ containerVersion, vaultId, kdf, cipher })`。
- 错误密码与认证失败统一返回 `E_BAD_PASSWORD_OR_CORRUPT`，不区分原因。

canonical JSON 采用共享纯函数 `canonicalStringify`：对象键递归排序、无多余空白、拒绝 `undefined`/非有限数。该函数单测覆盖，主进程与容器共用。

### 3. 模块职责

| 模块 | 职责 |
| --- | --- |
| `src/shared/canonical-json.ts` | 稳定序列化，纯函数 |
| `src/shared/schemas/vault.ts` | zod 入参 schema（create/open/unlock/save） |
| `src/main/services/crypto.ts` | scrypt、AES-GCM、容器序列化/解析、payload 编解码 |
| `src/main/services/vault-file.ts` | 读取 Header、创建/解锁文件、原子写入、外部修改检测 |
| `src/main/services/session.ts` | 会话状态机、DEK 持有、创建/打开/解锁/保存/锁定/关闭、自动锁定 |
| `src/main/services/paths.ts` | 数据目录、临时文件命名、路径授权集合 |
| `src/main/services/logger.ts` | 结构化脱敏日志（本变更只记录生命周期事件与错误码） |
| `src/main/ipc/index.ts` | 注册 `vault:*` / `session:touch` / 对话框 handler，统一 `Result<T>` |
| `src/renderer/src/stores/session-store.ts` | 会话状态、路径、名称、锁定原因 |
| `src/renderer/src/stores/vault-store.ts` | payload、dirty、lastSavedAt |
| `src/renderer/src/routes/*` | 欢迎、创建、打开/解锁、锁定、空工作台 |

替代方案：把加密逻辑放在 SessionService 内；会使密钥生命周期与文件格式耦合，难以单测，未采用。

### 4. 会话状态机与自动锁定

```text
BOOT -> WELCOME -> (创建) -> UNLOCKED
             \-> (打开文件) -> LOCKED -> (解锁) -> UNLOCKED
UNLOCKED --手动/空闲到期/休眠/锁屏/关闭--> LOCKED 或 WELCOME
```

- 状态保存在主进程；`vault:get-session` 返回状态、路径、名称，不返回密钥或 payload。
- 自动锁定计时器在主进程，每 10 秒检查一次 `lastActivityAt`；`autoLockMinutes = 0` 从不。
- 渲染进程监听 `pointerdown/keydown/scroll/input`，节流 5 秒调用 `session:touch`。
- 锁定前握手：主进程发送 `vault:lock-pending`，渲染进程保存未落盘修改后调用 `vault:lock`；主进程最多等待 2 秒，超时强制锁定。
- `powerMonitor` 的 `suspend` / `lock-screen` 立即触发锁定。
- 锁定动作：`dek.fill(0)`、清空 payload 引用、广播 `vault:locked`；渲染进程清空 store 并 `location.reload()`（锁定页重新加载，丢弃堆内明文）。

### 5. 保存与外部修改

- 渲染进程每次提交型变更递增 `revision`，500ms 防抖后调用 `vault:save`。
- 主进程串行化保存（Promise 队列）；忽略旧 revision 请求。
- 保存前 `stat` 对比打开时记录的 `mtimeMs` 与 `size`；不一致返回 `E_FILE_MODIFIED`。
- 同目录临时文件 `.<name>.tmp-<pid>-<random>`：写入 → `fsync` → `rename`；失败清理临时文件并返回 `E_SAVE_FAILED`。
- 本增量不实现 `.bak`、导入前备份与修改主密码备份，留给 M6/M8。

### 6. 路径授权

- 文件路径只能来自系统对话框返回、最近列表或当前会话。
- 主进程维护 `grantedPaths` 集合：`dialog:pick-vault`、`dialog:pick-new-vault-path` 成功后加入。
- `vault:open` / `vault:create` 校验路径在集合内或等于当前会话路径，否则返回 `E_INVALID_INPUT`。
- 路径不进入日志（只记录操作结果）。

### 7. IPC 与校验

- 通道与类型沿用 `src/shared/ipc-channels.ts` 与 `src/shared/types/ipc.ts`；事件 `vault:locked`、`vault:lock-pending`、`vault:save-error`。
- 所有 invoke handler 用 zod 校验入参；校验失败 `E_INVALID_INPUT`。
- handler 内异常统一转 `E_INTERNAL`，仅记录脱敏后的 code/message。
- 渲染进程只通过 `window.workbench` 访问。

### 8. 最小界面

- 欢迎页：创建、打开、最近密码库（最近列表可空）。
- 创建页：名称、主密码、确认、自动锁定、不可恢复提示与确认。
- 打开页：选择 `.vault`、输入密码；错误只显示统一文案。
- 锁定页：输入主密码解锁；无任何凭据内容。
- 工作台：显示密码库名称与“锁定/关闭密码库”，不展示凭据。
- 所有页面使用 Ant Design 表单与固定安全文案；密码输入默认遮挡且不回填。

### 9. 测试策略

- 单元测试：canonical JSON、KDF 参数与密钥长度、容器字节布局、AES-GCM 往返、篡改检测、错误密码统一错误、原子写入、外部修改检测、schema 校验、路径授权。
- 测试向量：允许注入固定 salt/DEK/nonce 的底层函数，验证字节级行为；生产入口使用随机值。
- 性能：默认参数 scrypt 每次约数百毫秒；大部分单测使用 N=16384 注入参数，另保留一条生产参数的慢速用例。
- 集成测试：创建 → 保存 → 重新打开 → 解锁 → 数据一致 → 锁定 → 敏感操作被拒；错误密码/损坏文件不影响原文件。
- 会话测试：Vitest fake timers 验证自动锁定与 touch；`powerMonitor` 行为通过可注入开关模拟。
- 组件测试：本增量以构建通过 + 手工路径为主；表单与锁定清理在后续组件测试基线中补齐。

## Risks / Trade-offs

- [scrypt 内存与耗时] → 显式 maxmem；测试注入低成本参数；接受解锁约 250–600ms。
- [Windows rename 非严格原子] → 临时文件与目标同目录；失败保留原文件并提示；不跨盘写入。
- [Node/V8 不保证密钥内存完全擦除] → `Buffer.fill(0)` + 尽快丢弃引用；在安全说明中如实描述边界。
- [渲染进程短暂持有主密码] → 输入后立即 IPC 并清空表单状态；不写入任何持久化介质。
- [锁定握手可能丢失最后一次修改] → 最多等待 2 秒后强制锁定并提示；安全优先。
- [路径授权集合被滥用] → 只加入对话框返回的路径；拒绝任意构造路径。
- [大量 payload 内存复制] → 限制 512 MB；本增量空库与少量元数据规模远低于上限。

## Migration Plan

- 新库直接写入 `schemaVersion = 2` 与 `containerVersion = 1`；不生成 v0.1 数据。
- 不修改用户已有文件；首次发布前无历史版本需要迁移。
- 回滚：删除 `.vault` 与本地构建产物即可；不涉及数据库或服务端。

## Open Questions

无。凭据字段、图片与导入策略属于后续变更，不阻塞本设计。
