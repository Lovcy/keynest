# Design

## Context

阶段 4 已交付桌面侧 Native Messaging host 与只读桥接协议（`PING`、`GET_VAULT_STATUS`、`GET_MATCHES`、`GET_FILL_DATA`），host 通过 `\\.\pipe\keynest-<uuid>` 与主实例通信，白名单 `BRIDGE_ALLOWED_ORIGINS` 当前为空数组。阶段 5 要补上浏览器侧：一个 Manifest V3 扩展，用户点击后查询匹配凭据、选择一条、填充到当前页面。

约束（来自 `AGENTS.md` 与阶段 4 设计）：

- 不引入服务端、数据库、云同步、遥测；扩展不得持久化任何明文。
- 只允许 Node 官方 `crypto`；扩展侧不使用任何密码学。
- 不改变 vault 容器、payload schema、KDF/AEAD/AAD/nonce 规则与既有 IPC 通道。
- 桥接协议只读；扩展不写回密码库。
- 错误只使用 `src/shared/error-codes.ts` 中已定义的固定错误码与固定文案。

现有可复用资产：

- `src/shared/constants.ts`：`BRIDGE_PROTOCOL_VERSION`、`BRIDGE_MANIFEST_NAME`、`BRIDGE_ALLOWED_ORIGINS`、`BRIDGE_RESPONSE_TIMEOUT_MS`。
- `src/shared/error-codes.ts`：`ERROR_MESSAGES` 已含 `E_APP_NOT_RUNNING`、`E_LOCKED`、`E_TIMEOUT`、`E_PROTOCOL_VERSION` 等固定文案。
- `src/shared/types/bridge.ts`：`BridgeRequest`、`BridgeResponse`、`BridgeMatch`、`FillDataResult`。
- `src/shared/types/common.ts`：`Result<T>`、`AppError`。
- `src/main/services/native-manifest.ts`：`allowed_origins` 由 `BRIDGE_ALLOWED_ORIGINS` 注入，格式校验已存在。
- `src/test/e2e/app-fixture.ts`、`helpers.ts`：Electron 启动与 UI 自动化辅助。

## Goals / Non-Goals

**Goals:**

- 扩展在用户点击后完成「查询 → 选择 → 确认 → 填充」全链路，全程不自动填充。
- 扩展 ID 固定，使 host 白名单可以精确到单个扩展。
- 扩展产物可复现构建（`npm run build:extension`），并被自动化 E2E 覆盖。
- 扩展侧不持有任何长期状态：popup 关闭即释放连接与明文。

**Non-Goals:**

- 不做「从浏览器保存到密码库」（写操作留到后续阶段）。
- 不做自动填充、不做页面加载时扫描、不做密码生成、不做 TOTP。
- 不做跨域 iframe 内的表单填充。
- 不发布 Chrome Web Store / Edge Add-ons（需要开发者账号与审核）；本阶段只产出可「加载已解压的扩展程序」的目录。
- 不制作扩展图标资源（沿用浏览器默认图标），留到发布阶段。
- 不改变 host 侧协议、白名单校验逻辑与错误码集合。

## Decisions

### D1. 扩展用 Vite 多入口构建，产物输出到 `dist-extension/`

扩展源码放在仓库根 `extension/`，用独立的 `vite.extension.config.ts` 构建：

- `build.rollupOptions.input`：`popup.html` 与 `content.ts` 两个入口。
- `build.outDir: 'dist-extension'`，`emptyOutDir: true`。
- `publicDir: 'extension/public'`，用于原样拷贝 `manifest.json`。
- `build.target: 'chrome114'`（MV3 与 `chrome.scripting` 的最低要求）。
- 通过 `@shared` 别名复用 `src/shared` 的类型、常量与错误文案。

**备选**：把扩展塞进 `electron.vite.config.ts` 的 renderer 段。否决——扩展与 Electron 渲染进程的构建目标、CSP、产物目录都不同，混在一起会让两边都变复杂。

**备选**：用 `tsc` 直接编译扩展。否决——`popup.html` 与 `content.ts` 需要打包与资源处理，Vite 更直接。

### D2. 不设 background service worker

popup 自己持有原生消息连接，不设 MV3 service worker。

理由：

- MV3 service worker 在空闲 30 秒后被浏览器回收，原生端口会静默断开，需要额外保活逻辑，而保活本身又需要状态。
- 没有 service worker 就没有跨页面共享状态，天然满足「不持久化明文」。
- popup 关闭即页面销毁，端口随之关闭，清理语义最干净。

代价：每次打开 popup 都要重新 `connectNative` 并重新查询。桥接协议本身是无状态的（每次请求自带 `requestId`），这个代价可以接受。

### D3. 固定扩展 ID：manifest `key` + 生成/校验脚本

Chrome 用 manifest 中 `key` 字段（SPKI DER 公钥的 base64）推导扩展 ID：

1. `sha256(DER)` 取前 16 字节（32 个十六进制字符）。
2. 每个十六进制字符映射到 `a`–`p`（`0→a` … `f→p`）。

新增 `scripts/extension-id.mjs`：

- `--generate`：用 `node:crypto` 的 `generateKeyPairSync('rsa', { modulusLength: 2048 })` 生成密钥对，导出 SPKI DER 公钥，打印 manifest 的 `key` 值与对应扩展 ID。私钥不入库（unpacked 加载只需要公钥）。
- 默认：读取 `extension/public/manifest.json` 的 `key`，打印推导出的扩展 ID。

`BRIDGE_ALLOWED_ORIGINS` 填入 `chrome-extension://<扩展 ID>/*`。Chrome 把 `allowed_origins` 当 match pattern 解析，必须带路径段；裸扩展 ID 会被 Chrome 判为 "Empty path" 并拒绝加载 manifest（E2E 实测）。

配套契约测试 `src/test/unit/shared/extension-manifest.test.ts` 直接读 `extension/public/manifest.json`，断言：

- `manifest_version === 3`。
- `permissions` 深等于 `['nativeMessaging', 'scripting']`。
- `host_permissions` 深等于 `['http://*/*', 'https://*/*']`。
- 不存在 `content_scripts`、`externally_connectable`、`<all_urls>`。
- 由 `key` 推导出的 ID 与 `BRIDGE_ALLOWED_ORIGINS` 完全一致。

最后一条是防漂移的关键：任何人改了 manifest 的 `key` 或改了白名单常量，测试都会失败。

### D4. 权限模型：全站点 `host_permissions` + 按需注入

用户已确认采用全站点主机权限：

```json
{
  "permissions": ["nativeMessaging", "scripting"],
  "host_permissions": ["http://*/*", "https://*/*"]
}
```

不声明 `activeTab`、`tabs`、`<all_urls>`，也不声明静态 `content_scripts`。

理由：

- Playwright 无法模拟点击浏览器工具栏图标，没有主机权限就拿不到 `chrome.scripting.executeScript` 的授权，自动 E2E 只能覆盖查询链路，填充环节只能人工验收。用户选择用主机权限换取完整链路可自动化。
- 仍然按需注入：即使有主机权限，也不在 manifest 里声明 `content_scripts`，页面在用户点击扩展之前不运行任何扩展脚本。

取舍：安装时 Chrome 会提示「读取和更改所有网站上的数据」。这一点写进 `docs/BROWSER_EXTENSION.md`，并在阶段 8 发布说明中提示用户。

### D5. 原生消息客户端封装为可注入模块

`extension/lib/bridge-client.ts`：

```ts
export interface BridgeClientOptions {
  connectNative?: (name: string) => chrome.runtime.Port
  timeoutMs?: number
}

export function createBridgeClient(options: BridgeClientOptions): {
  request<T>(type: BridgeRequestType, payload?: unknown): Promise<Result<T>>
  dispose(): void
}
```

- 首次 `request` 时惰性 `connectNative(BRIDGE_MANIFEST_NAME)`，后续请求复用同一端口。
- 请求信封 `{ protocolVersion: BRIDGE_PROTOCOL_VERSION, requestId: crypto.randomUUID(), type, payload }`。
- 响应按 `requestId` 关联；`protocolVersion` 不一致 → `E_PROTOCOL_VERSION`；`requestId` 不匹配 → 丢弃该响应（不误配）。
- 扩展侧超时取 `BRIDGE_RESPONSE_TIMEOUT_MS + 3000`：host 自身 5 秒超时并返回 `E_TIMEOUT`，扩展侧留 3 秒余量，让「host 自己报告超时」和「host 完全没响应」走同一条固定文案但可区分日志。
- `port.onDisconnect` → 所有 pending 请求以 `E_APP_NOT_RUNNING` 失败。
- `dispose()` 断开端口并清空 pending。

`connectNative` 可注入，单测用假端口驱动。

### D6. 字段定位与填充：`extension/lib/fill-fields.ts`

纯 DOM 函数，输入 `Document`，不依赖 `chrome.*`，可单测：

```ts
export interface FillTargets {
  username: HTMLInputElement | null
  password: HTMLInputElement
}

export function findFillTargets(doc: Document): FillTargets | null
export function applyFill(doc: Document, values: { username?: string; password: string }): boolean
```

`findFillTargets` 规则：

1. 候选密码框 = 所有 `input[type=password]`，过滤 `disabled`、`readOnly`、`type=hidden`、不可见（`offsetParent === null` 且 `getComputedStyle` 的 `position` 不是 `fixed`）。
2. 取第一个可见的密码框。
3. 用户名候选 = 同一 `form`（无 form 时用整个 `document`）内的 `input[type=text|email|tel]`，同样过滤不可见/禁用。
4. 优先 `autocomplete` 为 `username` 或 `email` 的候选；否则取密码框之前（DOM 顺序）最近的文本类输入框；都没有则为 `null`。

`applyFill` 规则：

1. 用原生 setter 写入：`Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)`。
2. 依次派发 `input`（`bubbles: true, composed: true`）与 `change`（`bubbles: true`）。
3. 先聚焦用户名再聚焦密码，最后把焦点留在密码框（模拟真实输入顺序）。
4. 不调用 `form.submit()`、不派发 `submit` 事件。

用原生 setter 的原因：React 等框架在元素实例上劫持了 `value` 的 setter，直接 `input.value = x` 不会触发框架的 `onChange`；走原型 setter 再派发事件是让受控组件感知变更的标准做法。

### D7. content script：按需注入 + 幂等 + 消息协议

`extension/content.ts` 构建为 IIFE，由 popup 通过 `chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] })` 注入。

- 幂等：用 `globalThis` 上的一个标记（`Symbol.for('keynest.contentLoaded')`）判断是否已注入；已注入则直接返回，避免重复注册监听。
- 监听 `chrome.runtime.onMessage`，只接受 `{ type: 'KEYNEST_FILL', username?: string, password: string }`。
- 调用 `findFillTargets(document)`；找不到密码框 → 回 `{ ok: false, reason: 'NO_PASSWORD_FIELD' }`。
- 调用 `applyFill` → 回 `{ ok: true }` 或 `{ ok: false, reason: 'FILL_FAILED' }`。
- 不读取页面任何内容，不向外部发送任何数据。

### D8. popup：确认后才取秘密

`extension/popup.ts` + `extension/lib/popup-view.ts`（DOM 渲染与事件，可单测）：

1. 解析目标标签页（见 D9）。非 `http`/`https` → 显示固定提示，不连接 host。
2. `GET_MATCHES` → 渲染列表：凭据名称、类型、用户名、账号项数量。不渲染密码、PIN、卡号、备注。
3. 用户点击某条 → 显示确认区（只显示凭据名称与用户名，**不含密码**）。
4. 用户确认 → 才发送 `GET_FILL_DATA` → 注入 content script → `chrome.tabs.sendMessage` 发送填充数据 → 显示结果。
5. 用户取消或关闭 popup → 不发送 `GET_FILL_DATA`，页面不变。

把 `GET_FILL_DATA` 放在确认之后，是为了让秘密在 popup 内存里存在的时间尽可能短。

### D9. 目标标签页解析

```ts
export function pickTargetTab(tabs: readonly TabInfo[]): TabInfo | null
```

- 输入是 `chrome.tabs.query({})` 的结果（只取 `id`、`url`、`active`）。
- 过滤出 `url` 以 `http://` 或 `https://` 开头的标签页。
- 优先 `active === true` 的那个；否则取列表中的第一个。
- 没有 http(s) 标签页 → `null`。

为什么需要回退：popup 正常是通过工具栏图标打开的，`chrome.tabs.query({ active: true, currentWindow: true })` 拿到的就是用户当前页面。但自动 E2E 无法点击工具栏图标，只能把 `popup.html` 当作普通标签页打开，此时「当前活动标签页」是 popup 自己。回退规则让两种打开方式都能工作，也让用户在标签页里手动打开 `popup.html` 时不会得到一个空界面。

### D10. 错误文案复用 `ERROR_MESSAGES`

扩展不新建文案表，直接 `import { ERROR_MESSAGES } from '@shared/error-codes'`，按 `error.code` 取固定文案。未知错误码（理论上不会发生）落到 `E_INTERNAL` 的文案，绝不显示 `error.message` 或原始对象。

### D11. 测试策略

| 层级 | 位置 | 覆盖 |
| --- | --- | --- |
| 纯函数单测 | `src/test/unit/extension/fill-fields.test.ts` | 标准表单、`autocomplete` 优先、只有密码框、多密码框、无密码框、React 受控输入感知、不提交表单 |
| 纯函数单测 | `src/test/unit/extension/tab-target.test.ts` | 活动标签页优先、回退到第一个 http(s)、无 http(s) 返回 null |
| 模块单测 | `src/test/unit/extension/bridge-client.test.ts` | 正常往返、`requestId` 不匹配、协议版本不匹配、超时、端口断开、`dispose` 清理 |
| 模块单测 | `src/test/unit/extension/popup-view.test.ts` | 列表渲染不含秘密、空状态、错误文案、确认前不取秘密 |
| 契约测试 | `src/test/unit/shared/extension-manifest.test.ts` | manifest 权限集合、无静态 content script、扩展 ID 与白名单一致 |
| E2E | `src/test/e2e-extension/extension.spec.ts` | 打包应用 + 注册 host + Chromium 加载扩展，跑通查询与填充 |

单测用 jsdom（`vitest.config.mts` 已为组件测试配置 jsdom 环境，按文件用 `// @vitest-environment jsdom` 切换）。

### D12. E2E：打包应用 + 真实 Chromium + 真实扩展

新增 `playwright.extension.config.ts`（`testDir: './src/test/e2e-extension'`，`workers: 1`，`fullyParallel: false`），与常规 E2E 分开，避免拖慢 `npm run test:e2e`。

`npm run test:e2e:extension` 依次执行：

1. `npm run build` —— 产出 `out/`。
2. `npm run build:extension` —— 产出 `dist-extension/`。
3. `npx electron-builder --win --dir` —— 产出 `dist/win-unpacked/keynest.exe`。扩展 E2E 必须用打包产物，因为 host manifest 的注册在 `src/main/index.ts` 里被 `app.isPackaged` 门禁，且 Native Messaging manifest 的 `path` 不支持传参数，无法指向 `electron.exe + .`。
4. `playwright test --config playwright.extension.config.ts`。

测试流程：

1. 用临时目录启动 `dist/win-unpacked/keynest.exe`（`--user-data-dir` 指向临时目录）。应用启动时自动写入并注册 host manifest，`allowed_origins` 来自 `BRIDGE_ALLOWED_ORIGINS`。
2. 用 UI 自动化创建密码库并添加一条凭据，`url` 指向本地 HTTP 服务。
3. 启动本地 Node HTTP 服务，提供含 `input[type=text]` + `input[type=password]` 的登录页。
4. `chromium.launchPersistentContext` 加载扩展：`--disable-extensions-except=dist-extension --load-extension=dist-extension`，`headless: false`（扩展需要真实浏览器环境）。
5. 打开登录页；再把 `chrome-extension://<id>/popup.html` 作为标签页打开（见 D9 的回退规则）。
6. 断言 popup 列表出现凭据名称 → 点击 → 确认 → 断言登录页两个输入框的值等于凭据内容。
7. 收尾：关闭浏览器、关闭应用、`reg delete` 删除两个 Native Messaging 注册表项、删除临时目录。

E2E 只使用 `example.test` 与 `127.0.0.1` 假数据，不接触真实凭据。

### D13. 打包与分发

本阶段只产出 `dist-extension/` 目录，用户通过 `chrome://extensions` → 开发者模式 → 加载已解压的扩展程序 安装。扩展 `version` 与 `package.json` 的 `version` 保持一致（构建时由 Vite 注入或手写并加契约测试断言一致）。

不发布商店，因此不需要打包 `.crx`、不需要签名、不需要更新 URL。

### D14. 帧长度改为小端，并补发 stdout 对齐帧

E2E 在真实 Chrome 下跑通前暴露了两个阶段 4 遗留的协议缺陷，本阶段一并修正：

1. **长度前缀必须是小端。** Chrome 的 Native Messaging 按主机本地字节序解析长度字段，Windows 为小端。
   阶段 4 实现成了大端，Chrome 会把 `00 00 00 75` 读成 `0x75000000`（1962934272 字节）并直接断开通道。
   `src/shared/bridge-protocol.ts` 改为小端；host 与主实例之间的命名管道复用同一套编解码，避免出现两种协议。
2. **Electron 启动时会向 stdout 写 2 字节的 `\r\n`**（早于任何应用代码执行，无法用任何 Electron 开关抑制，
   只有 `ELECTRON_RUN_AS_NODE=1` 才干净）。Chrome 把 host stdout 的前 4 字节当作长度，这 2 字节会让通道失步。
   host 启动后先补发一条 2573 字节的空消息（`encodeStdoutAlignmentPrimer`）：Chrome 读到的长度正好是
   `\r\n` 的数值 `0x0a0d`，于是它把 `\r\n` 连同本帧一起消费掉，之后的帧恢复对齐。

代价与风险：对齐帧依赖 Electron 的启动行为，Electron 升级后若行为变化，扩展 E2E 会失败（这是有意的
哨兵）。替代方案是安装时附带一个用 `csc.exe` 编译的原生启动器再 `ELECTRON_RUN_AS_NODE=1` 重启，
但那会引入构建期工具链依赖，收益不足以抵消复杂度。

## Risks / Trade-offs

- **全站点主机权限带来「读取和更改所有网站上的数据」安装提示** → 按需注入（不声明静态 content script），并在 `docs/BROWSER_EXTENSION.md` 与阶段 8 发布说明中解释原因；扩展代码不读取页面内容，只在用户确认后写入两个字段。
- **Playwright 无法点击工具栏图标，E2E 以标签页方式打开 popup** → 目标标签页解析加入 http(s) 回退规则（D9）；该规则同时让真实用户手动打开 `popup.html` 时可用。
- **E2E 需要写 HKCU 注册表并启动打包产物** → 专用 `playwright.extension.config.ts` 与专用脚本，测试收尾 `reg delete` 清理；不污染常规 `npm run test:e2e`。
- **扩展 ID 与 `BRIDGE_ALLOWED_ORIGINS` 漂移会导致扩展连不上 host** → 契约测试直接从 manifest 推导 ID 并与常量比对（D3）。
- **打包应用是否接受 `--user-data-dir` 开关** → 实现时先验证；若不生效，改为在 `src/main/index.ts` 的 E2E 分支中同时接受 `PW_E2E_USER_DATA_DIR`（该变量已存在且只影响 userData 路径，不涉及密钥），并在 tasks 中记录。
- **React/Vue 受控输入可能不感知填充** → 原生 setter + `input`/`change` 事件（D6），并有 jsdom 回归测试覆盖 React 受控组件。
- **跨域 iframe 内的登录表单无法填充** → 明确不支持，popup 显示固定提示；content script 只在顶层文档注入。
- **扩展无图标** → 沿用浏览器默认图标，留到阶段 8 发布前补齐。
- **Chrome 与 Edge 的 `chrome.scripting` 最低版本差异** → `build.target: 'chrome114'`，并在文档中标注最低浏览器版本。
- **popup 每次打开都重新连接 host** → 桥接协议无状态，代价可接受；若后续出现性能问题，再考虑引入 service worker 保活。

## Migration Plan

纯新增变更，不改数据格式、不改加密、不改既有 IPC 通道。

- 部署：`npm run build:extension` 产出 `dist-extension/`；用户在浏览器中加载该目录；桌面应用启动时自动注册 host manifest。
- 回滚：删除 `extension/`、`dist-extension/`、`vite.extension.config.ts`、`tsconfig.extension.json`、`playwright.extension.config.ts`、`src/test/e2e-extension/`、`scripts/extension-id.mjs`，把 `BRIDGE_ALLOWED_ORIGINS` 改回 `[]`，移除 `@types/chrome` 与相关 npm 脚本。host 侧协议与白名单校验逻辑无需改动。

## Open Questions

- 打包应用是否接受 `--user-data-dir` 开关（见 Risks）。实现时验证；若不生效则按上述回退方案处理，不影响规格与任务拆分。
- 扩展图标资源与商店发布留到阶段 8 发布准备时处理。