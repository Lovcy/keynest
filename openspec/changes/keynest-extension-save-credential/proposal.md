# Proposal

## Why

扩展目前只有读链路：用户能在登录页把**已有**凭据填进表单，但反过来——在浏览器里新注册的账号——必须切回桌面端手工录入。写通道缺失让扩展只覆盖了一半日常场景，`docs/BROWSER_EXTENSION.md` §5 也把「不做从浏览器保存到密码库」列为已知限制。本次补上这条写通道，并允许捕获当前页面登录字段以减少手填。

## What Changes

- 桥接协议新增写消息 `SAVE_CREDENTIAL`；原有四类只读消息（`PING`、`GET_VAULT_STATUS`、`GET_MATCHES`、`GET_FILL_DATA`）保持不变，继续不返回秘密以外的写入能力。
- 桥接服务端 `BridgeServer.handle` 由同步改为异步，写入请求不再由主进程直接落盘，而是委派给已打开的桌面端界面执行（界面保持唯一写入者）。
- 桌面端界面新增浏览器保存入口：接收主进程转发的请求，按「站点 + 用户名」合并进当前 vault，复用现有保存链路，回传结果。
- 扩展 popup 新增「保存到钥匣」表单：名称、用户名、密码、站点 URL、标签。
- 扩展新增登录字段捕获：用户点击扩展时读取当前页面登录表单的用户名与密码并预填到保存表单。
- **安全边界变更**：扩展从此会在用户点击后读取页面内容。`AGENTS.md` §1 与 §2、`docs/BROWSER_EXTENSION.md` §2 中「扩展不读取页面内容」的表述需要同步修订并记录该例外。不新增 manifest 权限（复用既有 `scripting` 与 `host_permissions`）。
- 新增固定错误码与文案：同名账号已存在等。

## Capabilities

### New Capabilities

- `browser-credential-save`: 从浏览器保存凭据的领域规则——字段校验、按站点与用户名去重、合并为新账号项、同名冲突回报、标签按名称复用或新建。

### Modified Capabilities

- `browser-bridge`: 新增写消息类型、异步响应、界面委派、写入的锁定门禁、超时与失败回报。
- `browser-extension`: popup 保存表单、标签选择、登录字段捕获与预填、错误状态、不持久化边界。
- `credential-fill`: 新增登录字段捕获要求，与填充复用同一套字段定位规则，且只在用户操作后读取。

## Impact

- 协议：`src/shared/types/bridge.ts`、`src/shared/schemas/bridge.ts`、`src/shared/error-codes.ts`
- 主进程：`src/main/services/browser-bridge.ts`、`src/main/services/bridge-server.ts`、`src/main/ipc/index.ts`（新增主→界面事件）
- 预加载：`src/preload/index.ts`、`src/preload/index.d.ts`（新增订阅）
- 界面：`src/renderer/src/stores/vault-store.ts`（合并复用 `src/shared/merge.ts` 与 `src/shared/url.ts`）
- 扩展：`extension/popup.ts`、`extension/lib/popup-controller.ts`、`extension/lib/popup-view.ts`、`extension/lib/content-script.ts`、`extension/lib/fill-fields.ts`
- 契约与测试：桥接契约测试、`src/test/unit/framework/ipc-contract.test.ts`、`npm run test:e2e:extension`
- 文档：`docs/BROWSER_BRIDGE.md`、`docs/BROWSER_EXTENSION.md`、`AGENTS.md`