# Proposal

## Why

现有扩展只能「点开图标 → 在 popup 里选一条 → 点填充」。用户在登录页必须先意识到要打开扩展、找到图标、再在 popup 里挑账号，多账号站点尤其繁琐。同时主进程 `GET_FILL_DATA` 只按 `credentialId` 取凭据，**不校验站点**——任何持有凭据 id 的调用方都能取到明文密码，这是既有的安全缺口。

## What Changes

- 新增 `background` service worker：content script 无法直接调用 `chrome.runtime.connectNative`，桥接请求必须经 worker 中转。
- content script 改为通过 `chrome.scripting.registerContentScripts` **运行时注册**，页面加载即注入，仍不写入 manifest 的 `content_scripts`；注册幂等，重复调用不重复注入。
- 用户聚焦密码输入框且当前站点有匹配凭据时，页面内出现「钥匣 · N」入口；点击展开候选，点选后才请求密码并写入输入框。
- 浮层只含凭据名与用户名，**不含密码**；浮层用 shadow DOM 隔离样式。
- 多账号凭据的每个账号项在浮层中单独成行。
- `GET_FILL_DATA` 的 `origin` 改为必填，主进程用 `isSiteMatch` 复核站点，不匹配返回 `E_INVALID_MESSAGE` 且不返回任何字段。
- `GET_MATCHES` 的凭据摘要增加账号项列表（上限 10 条），`itemCount` 保留真实总数。
- 桥接协议版本从 1 升到 2；旧扩展会被主进程的版本检查拒绝。
- **BREAKING（安全）**：任何未携带匹配 origin 的 `GET_FILL_DATA` 都会被拒绝。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `browser-extension`: 注入方式从「点击后注入」改为运行时注册；新增页面内候选浮层；安全边界条款同步。
- `browser-bridge`: 协议版本 2；`GET_MATCHES` 返回账号项摘要；`GET_FILL_DATA` 站点二次校验。

## Impact

- 扩展：新增 `extension/background.ts`、`extension/lib/register-content-script.ts`、`extension/lib/bridge-router.ts`、`extension/lib/inline-prompt.ts`；改造 `content.ts`、`lib/content-script.ts`、`public/manifest.json`；构建新增 `vite.extension-background.config.ts`。
- 共享层：`src/shared/constants.ts`、`src/shared/types/bridge.ts`、`src/shared/schemas/bridge.ts`。
- 主进程：`src/main/services/browser-bridge.ts`。
- IPC：不新增通道。
- 数据模型：`.vault` 容器、`VaultPayload`、`settings.json` 均不变。
- 依赖：无新增依赖。
- 测试：主进程 origin 校验与摘要映射、扩展侧注册/路由/浮层/聚焦触发单元测试，以及真实 Chrome 的扩展 E2E。
- 文档：`docs/features/smart-autofill/` 下 5 份。

## Out of Scope

- 密码更新检测（在登录页输入了新密码时提示更新已存凭据）。
- 自动填充与自动提交。
- iframe 内填充。
- 非密码输入框的智能识别。
- 页面内保存新凭据（仍走 popup）。
- 键盘快捷键与扩展图标 badge。
