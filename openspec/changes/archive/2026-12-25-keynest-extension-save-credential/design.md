# Design

## Context

见 `proposal.md` 的 Why。以下现状约束决定实现方式：

- 链路为「扩展 → host（`keynest.exe` host 模式）→ Windows 命名管道 → 主实例 → `browser-bridge` 分发」。`BridgeServer.handle` 目前是**同步**签名 `(message: unknown) => BridgeResponse`（`src/main/services/bridge-server.ts:62`）。
- vault 文件被运行中的主实例加锁（`file-lock.ts`），host 既不持有 payload 也不写盘。
- 渲染进程是当前**唯一写入者**：编辑发生在 renderer 的 `vaultStore`，整份 payload 经 `vault:save` 交给主进程 `session.save()`（`src/renderer/src/stores/vault-store.ts:84`、`src/main/ipc/handlers.ts:92`）。
- `session.performSave` 在 `payload.vault.revision < 当前 revision` 时**静默返回、不落盘**（`src/main/services/session.ts:322`）。
- 保存防抖窗口为 `SAVE_DEBOUNCE_MS = 500`。

## Goals / Non-Goals

**Goals:**

- 写通道复用界面既有的合并与保存链路，不新增第二条写盘路径。
- 写入期间界面仍是唯一写入者，不产生 revision 竞争。
- 协议向后兼容：只新增消息类型，不改帧格式与信封，`protocolVersion` 保持 1。
- 登录字段捕获复用填充已有的字段定位逻辑，不新增 manifest 权限。

**Non-Goals:**

- 不做自动保存或自动捕获：两者都只在用户点击后发生。
- 不做一次保存多个账号项（单次一条）。
- 不做跨设备同步、不做扩展侧离线队列。
- 不放宽 `contextIsolation`、`sandbox`、CSP 等既有安全配置。

## Decisions

### D1. 写入委派给渲染进程，主进程不直接写盘

**选择**：主进程只转发保存请求并回传结果，合并与保存都在 renderer 内完成。

**理由**：renderer 持有权威 payload 与 revision。若主进程直接 `session.save()` 把 revision 抬到 N+1，renderer 随后整份保存（revision N）会被 `performSave` 的 revision 比较**静默丢弃**，界面上的编辑凭空消失。反向同样不成立：主进程写完后，renderer 下一次整份保存会覆盖掉桥接写入。

**备选**：主进程写盘 + 通知 renderer 重载。否决——会丢掉 renderer 未保存的编辑（500ms 防抖窗口内），且需要新增「丢弃编辑」的确认交互，复杂度高于收益。

### D2. 主→界面事件 + 界面回执，用 correlationId 关联

主进程需要把请求交给 renderer 并拿到结果，采用：

1. 主进程 `webContents.send(IPC_EVENTS.browserSaveRequest, { correlationId, payload })`
2. renderer 订阅该事件，合并进 store，`flushVaultSave()` 等待落盘，再 `ipcRenderer.invoke(IPC_CHANNELS.browserSaveReply, { correlationId, result })`
3. 主进程侧维护 `pending: Map<correlationId, { resolve, timer }>`，5 秒超时清理并返回 `E_TIMEOUT`

**理由**：`ipcRenderer.invoke` 只能由 renderer 发起，主进程无法直接 await 渲染进程；事件 + 回执是唯一与现有 preload 模型一致的写法（`src/preload/index.ts:6` 的 `subscribe` 已实现订阅）。

**备选**：共享内存 / 轮询。否决——增加状态同步复杂度且无收益。

### D3. `BridgeServer.handle` 改为异步

签名改为 `(message: unknown) => BridgeResponse | Promise<BridgeResponse>`，`socket.on('data')` 回调改为逐帧 `await`。

**理由**：写消息需要等待「主进程 → 界面 → 落盘 → 回执」的完整往返。逐帧串行 await 可避免同一 socket 上响应乱序，也天然把并发写串行化。

**备选**：并发处理 + 按 `requestId` 匹配。否决——扩展客户端虽已校验 `requestId`，但并发写会让「同站点连续保存两条」产生交错，收益不明显。

### D4. 合并规则复用既有键，新增纯函数规划器

新增 `src/shared/browser-save.ts` 纯函数 `planBrowserSave(payload, input)`，返回 `{ status: 'created' | 'merged' | 'duplicate', payload }`。

- 凭据键复用 `merge.ts` 的 `credentialConflictKey` 语义：`${type}:${canonicalUrlKey(url)}`
- 账号键复用 `normalizeAccountKey`
- 站点 URL 为空时，退化为「凭据名称 + 账号冲突键」判定

**理由**：纯函数可单测，且与 CSV 导入的合并语义保持一致，避免出现两套去重规则。renderer 拿到 `status` 后分别走 `addCredential` 或 `updateCredential`。

### D5. 错误码

新增两个固定错误码与文案：

- `E_ACCOUNT_EXISTS` → 「该站点下已存在相同用户名的账号」
- `E_APP_BUSY` → 「应用正忙，请稍后重试」（界面不可达或未响应）

复用 `E_LOCKED`、`E_TIMEOUT`、`E_SAVE_FAILED`、`E_INVALID_MESSAGE`。

### D6. 捕获复用 content script 的字段定位

`extension/lib/fill-fields.ts` 已有字段定位逻辑（对应 `credential-fill` 规格）。新增只读消息 `READ_LOGIN_FIELDS`，返回 `{ username, password }`，不写入、不派发事件。注入路径复用 `chrome.scripting.executeScript`，**不新增 manifest 权限**（既有 `scripting` + `host_permissions` 已足够）。

跨域 iframe 不处理，与填充行为一致。

### D7. `protocolVersion` 保持 1

新增消息类型不改变帧格式与信封。旧扩展不会发新消息；新扩展对旧 host 会收到 `E_UNKNOWN_TYPE`，显示固定文案。

**备选**：bump 到 2。否决——会让所有已安装扩展立刻失效，而本次改动本身向后兼容。

## Risks / Trade-offs

- [应用在托盘运行、窗口被销毁] → renderer 不可达，返回 `E_APP_BUSY`，不写入；扩展显示固定文案。
- [保存过程中锁定] → 返回 `E_LOCKED`；pending 请求在 `SESSION_EVENTS.locked` 时立即失败，不等到超时。
- [扩展与界面同时编辑同一凭据] → 界面是唯一写入者，桥接写入在 renderer 内串行执行，不存在并发写；但用户可能感知到「刚填完又被合并」的顺序差异，属可接受。
- [密码经管道与 IPC 传输] → 与既有 `GET_FILL_DATA` 同等级；不落日志、不落盘；`SAVE_CREDENTIAL` 的 payload 同样受「键名匹配 `/password|secret|token|credential|master/i` 必须丢弃」的日志白名单约束。
- [安全边界放宽：扩展读取页面内容] → 只在用户点击后读取登录表单字段，不读取其他内容。需在 `AGENTS.md` §1/§2 与 `docs/BROWSER_EXTENSION.md` §2 记录该例外，并补「捕获范围受限」测试。
- [renderer 回执丢失导致主进程 pending 泄漏] → 超时统一清理，并在锁定/关闭时清空 pending。

## Migration Plan

无数据迁移。协议向后兼容，旧扩展不受影响。回滚只需移除扩展的保存入口，桥接新增的消息类型对旧扩展无副作用。

## Open Questions

- 是否需要「保存后立即填充」的联动？当前设计为保存与填充互相独立。