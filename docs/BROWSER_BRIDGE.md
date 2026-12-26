# 浏览器桥接（Native Messaging）

阶段 4 建立桌面侧的 Native Messaging host 与只读协议；阶段 5 交付浏览器扩展本体（见 `docs/BROWSER_EXTENSION.md`）。

## 1. 链路

```text
Chrome/Edge 扩展
   │  stdin/stdout，4 字节小端长度前缀 + UTF-8 JSON
   ▼
Native Messaging host（keynest.exe，host 模式）
   │  Windows 命名管道 \\.\pipe\keynest-<uuid>，同一套帧格式
   ▼
运行中的主实例（持有解锁态 payload）
```

host 不持有 payload，也不缓存任何响应明文；每条消息都实时向主实例取数。

## 2. host 启动判定

Chrome 的 Native Messaging manifest 只有 `path`，没有参数或环境变量字段，因此 host 复用主程序可执行文件：

- manifest 的 `path` 指向 `keynest.exe`
- 入口在创建窗口、申请单实例锁之前判断 `fs.fstatSync(0)` 与 `fs.fstatSync(1)` 的 `mode` 是否为 `S_IFIFO`
- Chrome 启动 host 时 stdin/stdout 都是管道；用户双击启动时是 NULL 或控制台

host 模式下不会申请单实例锁，也不会创建窗口。

Windows 上 Node 的 `Stats.isFIFO()` 对管道返回 `false`（`mode` 仍是 `0o010000`），因此判定按 `mode & 0o170000 === 0o010000` 实现。

Electron 在 Windows 上启动时会先向 stdout 写 2 字节的 `\r\n`（早于任何应用代码执行），而 Chrome 把 host stdout 的前 4 字节当作消息长度。host 启动后先补发一条 2573 字节的空消息（`encodeStdoutAlignmentPrimer`），让 Chrome 的首次读取正好消费掉这 2 字节偏移，之后的帧恢复对齐。该偏移由 Electron 的启动行为决定，扩展 E2E 会在真实 Chrome 下验证。

## 3. 连接信息

主实例启动时：

1. 生成 `\\.\pipe\keynest-<randomUUID>`
2. 写入 `<userData>/bridge.json`（仅当前用户可读）：

```json
{ "pipeName": "\\\\.\\pipe\\keynest-<uuid>", "protocolVersion": 1, "pid": 1234 }
```

3. 退出时关闭管道并删除该文件

host 启动时读取同一文件；文件缺失或管道不可用时，host 对后续消息返回 `E_APP_NOT_RUNNING` 并退出。

## 4. 协议

请求信封：

```json
{ "protocolVersion": 1, "requestId": "uuid", "type": "GET_MATCHES", "payload": { "origin": "https://example.com" } }
```

响应信封：

```json
{ "protocolVersion": 1, "requestId": "uuid", "ok": true, "data": { } }
```

错误响应：

```json
{ "protocolVersion": 1, "requestId": "uuid", "ok": false, "error": { "code": "E_LOCKED", "message": "密码库已锁定，请先解锁" } }
```

只读消息：

| type | payload | data |
| --- | --- | --- |
| `PING` | 无 | `{ protocolVersion, hostVersion, appRunning }` |
| `GET_VAULT_STATUS` | 无 | `{ status, vaultName }` |
| `GET_MATCHES` | `{ origin }` | `{ matches: [{ credentialId, name, type, username, itemCount }] }` |
| `GET_FILL_DATA` | `{ credentialId, itemId? }` | `{ credentialName, itemName, username, password }` |
| `GET_TAGS` | 无 | `{ tags: [{ id, name }] }` |

写消息：

| type | payload | data |
| --- | --- | --- |
| `SAVE_CREDENTIAL` | `{ name, type, username, password, url, tagNames }` | `{ outcome: 'created' \| 'merged', credentialId }` |

`SAVE_CREDENTIAL` 不在主进程落盘：主实例把请求转发给已打开的桌面端界面，由界面合并进当前密码库并走既有保存链路，再按 `correlationId` 回执。界面是密码库的唯一写入者，因此桥接写入不会与界面编辑产生 revision 竞争。

限制：单条消息 ≤ 64 KiB、每秒 ≤ 30 条、等待主实例响应 ≤ 5 秒。写消息的 5 秒覆盖「主实例 → 界面 → 落盘 → 回执」的完整往返；界面不可达返回 `E_APP_BUSY`，超时返回 `E_TIMEOUT`，同名冲突返回 `E_ACCOUNT_EXISTS`。

## 5. 手动 stdio 联调

host 是普通可执行文件，可以直接用管道喂帧。`scripts/bridge-probe.mjs` 会启动 host，发送 `PING` 与 `GET_VAULT_STATUS`，打印响应：

```powershell
node scripts/bridge-probe.mjs
```

默认启动 `out/main/index.js`（用本地 Electron 运行）；也可以指定打包后的可执行文件：

```powershell
node scripts/bridge-probe.mjs "C:\Program Files\KeyNest\keynest.exe"
```

运行前主程序需要已经启动并解锁，否则会看到 `E_APP_NOT_RUNNING`；未解锁时 `GET_MATCHES` 会返回 `E_LOCKED`。

## 6. 扩展接入

1. `src/shared/constants.ts` 的 `BRIDGE_ALLOWED_ORIGINS` 已填入正式扩展 ID
   `chrome-extension://mielldfebdgoddhhejpplibmmkooaink/*`，由 `extension/public/manifest.json` 的 `key` 推导。
   Chrome 把 `allowed_origins` 当 match pattern 解析，必须带路径段；裸扩展 ID 会被判为 "Empty path" 并拒绝加载 manifest。
2. 扩展的 `manifest.json` 声明 `nativeMessaging: "com.keynest.app.bridge"`。
3. 扩展 ID 与白名单的一致性由 `src/test/unit/shared/extension-manifest.test.ts` 守护；改动 manifest 的 `key` 后必须同步 `BRIDGE_EXTENSION_ID`，否则测试失败、扩展也连不上 host。
4. 重新推导扩展 ID：`node scripts/extension-id.mjs`；生成新密钥对：`node scripts/extension-id.mjs --generate`。

## 7. 安装与卸载

- 安装/升级：应用启动时按当前安装位置生成 `<userData>/bridge/com.keynest.app.bridge.json`，并写入
  `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.keynest.app.bridge` 与
  `HKCU\Software\Microsoft\Edge\NativeMessagingHosts\com.keynest.app.bridge`。
- 卸载：NSIS 的 `customUnInit` 只删除上述两个注册表项，不删除 vault、设置或备份。
- 注册失败不影响桌面密码管理核心功能。