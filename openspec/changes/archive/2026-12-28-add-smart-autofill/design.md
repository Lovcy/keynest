# Design

## 为什么必须有 background service worker

`chrome.runtime.connectNative` 只在扩展页面与 service worker 中可用，content script 没有该能力。因此桥接请求必须经 service worker 中转：content script 发 `chrome.runtime.sendMessage`，worker 用 `BridgeClient` 连命名管道，再把 `Result<T>` 原样回传。

## 注入方式：运行时注册而非静态声明

用 `chrome.scripting.registerContentScripts` 注册，不写 `manifest.json` 的 `content_scripts`。注册前先用 `getRegisteredContentScripts({ ids })` 查重，避免 service worker 重启后重复注册导致脚本被注入两次、页面出现两个浮层。

`allFrames: false`：本阶段不处理 iframe 内填充，不向子帧注入可缩小暴露面。

## 浮层为什么用 open shadow DOM

浮层最初设计为 `closed` shadow root，实现阶段发现 Playwright 无法定位 closed shadow root 内部节点，扩展 E2E 因此完全无法断言浮层内容。改为 `open` 后页面脚本可读取内部节点，但内部只有凭据名与用户名，密码从不进入浮层。

这是有意识的取舍：用极小的信息暴露换取可验证性。

## 主进程的 origin 校验边界

`GET_FILL_DATA` 新增必填 `origin`，主进程用 `isSiteMatch` 复核。必须明确：`origin` 是请求方自报字段，这是**一致性检查**而非站点身份验证——它能挡住跨站填充和本方实现错误，挡不住伪造来源的调用方。

真正的防线是 Native Messaging 只接受已注册扩展 ID 的连接，以及页面脚本无法伪造 `chrome.runtime` 消息。这一点已写入安全评审，避免后来被误读为完整的站点认证。

## 协议版本升级

`GET_FILL_DATA` 的 payload 契约变化与 `GET_MATCHES` 的响应结构变化都属破坏性变更，因此 `BRIDGE_PROTOCOL_VERSION` 从 1 升到 2。主进程既有的版本检查会把旧扩展挡在外面。不做兼容降级：静默接受缺 `origin` 的请求会留下一条绕过站点校验的路径。

## 多账号如何呈现

`BridgeMatch` 增加 `items` 摘要（`itemId` / `name` / `username`），上限 10 条，`itemCount` 保留真实总数。这样浮层能逐条列出账号项，而不需要为每个凭据再发一次请求。摘要不含密码、PIN、卡号与备注。

## 聚焦触发的去重

content script 只在密码框 `focusin` 时查询，并对同一元素去重；浮层收起后重置。不做轮询，不在页面加载时查询。挂载本身也用全局标记保证幂等，因为 popup 注入与常驻脚本可能先后执行。

## 实现中修掉的两个真实缺陷

1. `attachBackground` 曾把 `globalThis.scripting` 当作 chrome API 传入，实际应为 `chrome.scripting`；注册因此抛错并被 catch 吞掉，扩展 E2E 首轮看不到浮层。现在失败会输出 `console.warn`，且接口改为显式注入 `runtime` 与 `scripting`。
2. `registerContentScripts` 不接受 `matchAboutBlank` 字段，传入会导致整次注册被拒。已从接口与实现中移除。

两者都只有真实 Chrome 的扩展 E2E 能发现，单元测试覆盖不到。

## 测试策略

主进程与扩展的纯逻辑用单元测试覆盖：origin 校验的四种结果、摘要映射与截断、注册幂等、消息路由、浮层状态机、聚焦触发。

浮层与真实注入链路用扩展 E2E 覆盖：加载打包后的扩展，打开本地登录页，断言加载阶段无浮层、聚焦后出现入口、点选后密码写入且表单未提交、无匹配站点不出现入口。

扩展 E2E 依赖 electron-builder 打包，单轮耗时远高于常规 E2E，不计入 `npm run verify` 门禁。
