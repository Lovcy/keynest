# Design

## Context

仓库当前没有任何浏览器桥接代码（见 `docs/product-v2/keynest2/BROWSER_EXTENSION_AUDIT.md`）。可用的集成点：

- `SessionService` 持有解锁态 payload 与 DEK，`getSession()` 返回 `status` / `filePath` / `vaultName`。
- `src/shared/url.ts` 的 `normalizeOptionalUrl` / `canonicalUrlKey` 只服务导入去重，不能直接用于填充匹配。
- `LoggerService` 已有字段白名单与 `/password|secret|token|credential|master/i` 丢弃规则。
- 主进程已有 `VaultError` + 固定错误码 + `Result<T>` 的 IPC 约定。

约束：`src/shared/` 不得引入 Node API（渲染进程会打包它）；产品无服务器、无数据库；CSP `connect-src 'none'`；不新增第三方依赖。

## Goals / Non-Goals

**Goals:**

- 提供一个可被 Chrome/Edge 启动的 Native Messaging host，只暴露只读查询。
- host 与主实例之间只走本机命名管道，不监听 TCP。
- 站点匹配规则可单测、可复用，阶段 5 扩展与后续自动填充共用。
- host 崩溃、主程序未运行、消息非法都不影响桌面密码管理核心功能。

**Non-Goals:**

- 不实现浏览器扩展本体（阶段 5）。
- 不实现写操作（`SAVE_CREDENTIAL_REQUEST` / `UPDATE_CREDENTIAL_REQUEST` / `CANCEL_REQUEST`）。
- 不做 TOTP、自动填充脚本注入、跨域 iframe 处理。
- 不做 macOS/Linux 的 host 注册（本期只注册 Windows）。

## Decisions

### D1. host 复用主程序可执行文件，按 stdio 是否为管道判定 host 模式

Chrome 的 Native Messaging manifest 只有 `path`，没有参数或环境变量字段，因此 host 必须是独立可执行文件。三种做法：

- **A（采用）**：manifest 指向主程序 `keynest.exe`；入口在创建窗口、申请单实例锁之前先判断 `fs.fstatSync(0).isFIFO() && fs.fstatSync(1).isFIFO()`，成立则进入 host 模式。Chrome 启动 host 时 stdin/stdout 都是管道，用户双击启动时是 NULL 或控制台。
- **B**：安装时把主程序复制成 `keynest-native-host.exe`，按 `basename(process.execPath)` 判定。语义最明确，但 Electron 解包体积约 200 MB，复制会翻倍安装体积。
- **C**：`.cmd` 包装器 + `ELECTRON_RUN_AS_NODE`。Windows 的 `CreateProcess` 不直接执行批处理文件，不可靠。

选 A：不增加安装体积、不新增构建目标。兜底是 host 模式下若连不上主实例会立即退出，误判只会导致一次无害退出。若 headed browser 验收发现判定不可靠，回退到 B（在 tasks 中留了切换点）。

host 模式必须跳过 `app.requestSingleInstanceLock()`，否则会被当成第二实例直接退出。

### D2. host ↔ 主实例用 Windows 命名管道，管道名随机且写在 userData

- 主实例启动时生成 `\\.\pipe\keynest-<randomUUID>`，把 `{ pipeName, protocolVersion, pid }` 写入 `<userData>/bridge.json`（仅当前用户可读），退出时删除。
- host 启动时读 `<userData>/bridge.json`（host 同样是 Electron，`app.getPath('userData')` 得到同一路径），连接管道。
- 管道帧格式与 stdio 一致：4 字节大端长度 + UTF-8 JSON，复用同一套编解码。

备选：固定管道名 —— 否决，可预测的管道名会让本机其他进程更容易探测。备选：host 自己持有 payload —— 否决，payload 只在主实例内存中。

### D3. 协议信封与错误模型

```ts
interface BridgeRequest {
  protocolVersion: 1
  requestId: string
  type: 'PING' | 'GET_VAULT_STATUS' | 'GET_MATCHES' | 'GET_FILL_DATA'
  payload: unknown
}

interface BridgeResponse {
  protocolVersion: 1
  requestId: string
  ok: boolean
  data?: unknown
  error?: { code: BridgeErrorCode; message: string }
}
```

错误码新增到 `src/shared/error-codes.ts`，与既有错误码同一套固定中文文案：`E_PROTOCOL_VERSION`、`E_UNKNOWN_TYPE`、`E_INVALID_MESSAGE`、`E_MESSAGE_TOO_LARGE`、`E_RATE_LIMITED`、`E_TIMEOUT`、`E_LOCKED`、`E_NOT_FOUND`、`E_APP_NOT_RUNNING`。错误只回传错误码与固定文案，不回显消息内容。

### D4. 只读消息与返回字段

| 消息 | 入参 | 返回 |
| --- | --- | --- |
| `PING` | 无 | `{ protocolVersion, hostVersion, appRunning }` |
| `GET_VAULT_STATUS` | 无 | `{ status, vaultName }`（不含 `filePath`） |
| `GET_MATCHES` | `{ origin }` | `{ matches: [{ credentialId, name, type, username, itemCount }] }` |
| `GET_FILL_DATA` | `{ credentialId, itemId? }` | `{ credentialName, itemName, username, password }` |

匹配在主实例内完成（payload 只在主实例），host 只做校验与转发，不持有 payload。`GET_MATCHES` 不返回密码、PIN、卡号、备注与密码历史；`GET_FILL_DATA` 只返回用户名与密码，`itemId` 省略时取默认账号项。

### D5. 来源白名单与 manifest 注册

- manifest 名 `com.keynest.app.bridge`，`type: "stdio"`，`allowed_origins` 来自构建期常量 `BRIDGE_ALLOWED_ORIGINS`（`src/shared/constants.ts`）。
- 阶段 4 该常量为空数组（扩展尚不存在），manifest 仍生成，host 仍可经 stdio 直接测试；阶段 5 填入正式扩展 ID。
- 注册写入 `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.keynest.app.bridge` 与 `HKCU\Software\Microsoft\Edge\NativeMessagingHosts\com.keynest.app.bridge`，值为 manifest 绝对路径。
- 卸载只删注册表项，不删 vault、设置与备份。

### D6. 站点匹配：scheme 相等 + hostname 精确 + 有效端口相等

用户已确认：**默认精确 host 匹配**、**HTTP 默认允许**。

- `parseOrigin(origin)`：用 WHATWG `URL` 解析，只接受 `http`/`https`，拒绝路径、查询、片段、用户名与密码。
- `normalizeHostname`：`URL` 解析后的 `hostname` 已是小写 punycode，再去掉末尾点。`src/shared` 不引入 `node:url`，IDN 转换由全局 `URL` 完成（Node 与浏览器行为一致）。
- `isSiteMatch(credentialUrl, origin)`：scheme 相等 + hostname 完全相等 + 有效端口相等（`http`=80、`https`=443）。不使用 `endsWith`，不做子域继承。
- `matchCredentials(credentials, origin)`：筛选后按 `lastUsedAt` 倒序、再按名称升序稳定排序。

HTTP 允许意味着 `http://intranet.local` 能匹配同 scheme 的凭据；跨 scheme（`https` 凭据 vs `http` 来源）不匹配，避免降级填充。该选择的安全代价记录在 Risks。

### D7. 消息校验：大小、速率、超时

- 单条消息上限 64 KiB（Chrome 自身上限 1 MiB，取更小值）。
- 每秒最多 30 条，滑动窗口计数，超出返回 `E_RATE_LIMITED`。
- 单次请求等待主实例响应上限 5 秒，超时返回 `E_TIMEOUT`。
- 校验失败只回错误，不中断 host 进程。

### D8. 锁定门禁与明文生命周期

- 主实例在 `GET_MATCHES` / `GET_FILL_DATA` 前检查 `session.getSession().status === 'unlocked'`，否则返回 `E_LOCKED`。
- host 不缓存任何响应明文；每条消息实时向主实例取数。
- 主实例锁定或关闭时，命名管道服务端关闭，host 的后续请求返回 `E_APP_NOT_RUNNING`。

### D9. 日志与错误脱敏

- host 与桥接服务只记录事件类型、错误码、耗时与消息字节数，不记录 `origin`、`credentialId`、`username` 或任何凭据字段。
- 复用 `LoggerService` 的字段白名单；`origin` 属于用户访问信息，按既有规则不落日志。

### D10. 测试策略

- `site-matching`：纯函数单测覆盖子域、后缀/前缀混淆、IDN 同形异义字、端口、scheme、空网址。
- 协议编解码：长度前缀、非法 JSON、超大消息、未知类型、版本不匹配。
- host stdio 集成：测试中启动一个假命名管道服务端，spawn host 入口，验证 `PING` / `GET_VAULT_STATUS` / `GET_MATCHES` / `GET_FILL_DATA` 与锁定拒绝。
- manifest 生成与白名单校验：`allowed_origins` 含 `*` 或非扩展 ID 时判定非法。
- 安全扫描：桥接源码不含 `fetch` / `XMLHttpRequest` / `WebSocket` / `localStorage` / `indexedDB` / `console.*`。

## Risks / Trade-offs

- **host 模式判定依赖 stdio 管道** → 误判时 host 连不上主实例会立即退出；headed browser 验收若发现不可靠，切换到 D1 的方案 B（复制 exe）。
- **HTTP 默认允许**（用户确认）→ `http` 站点会拿到明文密码，存在被嗅探的风险。缓解：只允许同 scheme 匹配，不做 `https` → `http` 降级；阶段 5 的 popup 对 `http` 来源显示不安全提示。
- **精确 host 匹配** → 子域站点（`a.example.com`）不会命中 `example.com` 的凭据。缓解：用户可为子域单独建凭据；不做自动子域继承。
- **每次查询都启动一个 Electron 进程** → host 冷启动约 1 秒。缓解：Chrome 会复用已连接的 host 进程；`PING` 可用于预热。
- **`<userData>/bridge.json` 可被本机同用户读取** → 只包含随机管道名与协议版本，不含秘密；威胁模型与「能读本机用户目录」一致。
- **`allowed_origins` 阶段 4 为空** → 阶段 4 无法用真实扩展联调，只能 stdio 测试；端到端 headed browser 验收在阶段 5。
- **命名管道服务端是新的本机攻击面** → 只接受 JSON 协议、校验 schema、限流、不返回整个 payload；管道名随机。

## Migration Plan

- 纯新增链路：不改 vault 容器、payload schema、KDF/AEAD/AAD/nonce，不改既有 IPC 通道。
- 部署：安装时生成 manifest 并写注册表；卸载时删注册表项，保留 vault。
- 回滚：删除注册表项并移除桥接代码即可，不影响既有功能；已安装的扩展会因 host 缺失而报「未安装」。

## Open Questions

- 正式扩展 ID（阶段 5 确定后填入 `BRIDGE_ALLOWED_ORIGINS`）。
- host 是否应在主程序未运行时自动唤醒主程序（本期不做，返回 `E_APP_NOT_RUNNING`）。