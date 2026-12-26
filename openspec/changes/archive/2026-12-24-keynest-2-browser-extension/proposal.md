# Proposal

## Why

阶段 4 已建立桌面侧 Native Messaging host 与只读协议，但用户还无法在浏览器登录页使用凭据。阶段 5 交付 Chrome/Edge 扩展：用户点击扩展图标后查询匹配凭据、选择一条、填充到当前页面；全程不自动填充，扩展不持久化任何明文。

## What Changes

- 新增 `extension/` 扩展源码（TypeScript），经 Vite 构建为 `dist-extension/`：manifest v3、popup、background service worker、content script
- 扩展通过 `chrome.runtime.connectNative('com.keynest.app.bridge')` 调用阶段 4 的只读协议（`PING`、`GET_VAULT_STATUS`、`GET_MATCHES`、`GET_FILL_DATA`）
- 新增固定扩展 ID：manifest 写入 `key` 字段使 ID 稳定，`BRIDGE_ALLOWED_ORIGINS` 填入该 ID，host 侧白名单随之生效
- 新增字段定位与填充逻辑：只填充用户明确选中的凭据，不自动填充；填充后派发 `input`/`change` 事件让页面框架感知
- 新增权限模型：`host_permissions` 只声明 `http://*/*` 与 `https://*/*`，`permissions` 只声明 `nativeMessaging` 与 `scripting`；content script 仍在用户点击后才注入，不声明 `activeTab`、`tabs` 或 `<all_urls>`
- 新增错误状态：应用未运行、未解锁、协议版本不匹配、超时、无匹配凭据、页面不是 HTTP(S)
- 新增 Playwright 自动化 E2E：构建扩展 + 打包应用 + 注册 host manifest + Chromium 加载扩展，跑通查询与填充
- 新增 `npm run build:extension` 与 `npm run test:e2e:extension`

## Capabilities

### New Capabilities

- `browser-extension`: 扩展清单、权限、popup 交互、后台原生消息客户端、错误状态与清理
- `credential-fill`: 登录表单字段定位与填充规则（何时填充、填哪些字段、如何派发事件、不自动填充）

### Modified Capabilities

- `browser-bridge`: 来源白名单从「阶段 4 为空数组」改为「包含正式扩展 ID」

## Impact

- 新增 `extension/`（manifest、popup、background、content、原生消息客户端）
- 新增 `vite.extension.config.ts` 与 `npm run build:extension`
- 新增 `src/shared/fill-fields.ts`（纯 DOM 检测与填充，可单测）
- 修改 `src/shared/constants.ts` 的 `BRIDGE_ALLOWED_ORIGINS`
- 新增 `src/test/e2e/extension.spec.ts` 与 `npm run test:e2e:extension`
- 修改 `playwright.config.ts`（扩展 E2E 单独配置，避免拖慢常规 E2E）
- 不改变 vault 容器、payload schema、KDF/AEAD/AAD/nonce 规则与既有 IPC 通道