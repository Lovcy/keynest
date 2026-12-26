# KeyNest 2.0 · 浏览器扩展审计（阶段 0 只读审计）

- 审计日期：2026-12-24 · 基线：`main` @ `3568484`
- 结论：**仓库中不存在任何浏览器扩展、Native Messaging host、content script、background/service worker、popup 或 origin 校验代码。** 阶段 4/5 为全新增，且阶段 5 必须 headed browser 验收。

## 1. 现状盘点（源码证据）

| 检查项 | 结果 | 证据 |
| --- | --- | --- |
| `manifest.json` / 扩展目录 | 不存在 | `find . -name manifest.json` 无匹配（排除 `node_modules`） |
| content script / background / popup | 不存在 | `src/` 下无相关文件 |
| Native Messaging host | 不存在 | 无 host 可执行文件、无 manifest 注册逻辑 |
| 扩展相关依赖 | 无 | `package.json` 依赖仅 antd/react/zustand/zod/react-virtual 等 |
| 扩展相关测试 | 无 | `src/test/` 无扩展用例 |
| 域名匹配逻辑 | 仅导入冲突用 | `src/shared/url.ts:58-74`（`canonicalUrlKey`），**不用于填充** |
| 网络请求库 | 无 | 符合约束；CSP `connect-src 'none'` |

**结论**：扩展链路从零开始；现有 `url.ts` 的规范化只服务于导入去重，不能直接用作填充域名匹配。

## 2. 目标协议（据 `04-数据迁移与浏览器扩展.md` B）

### 2.1 用户流程（必须用户主动触发）

1. 用户打开登录页并点击扩展图标。
2. 扩展读取当前 tab origin。
3. 经 Native Messaging 请求桌面端查询匹配凭据摘要。
4. 桌面端校验 vault 已解锁、来源有效、会话有效。
5. 扩展展示匹配账号摘要。
6. 用户明确选择一条凭据。
7. 扩展请求该凭据最小填充字段。
8. 用户确认后填充。
9. popup 关闭/超时后清理短期状态。

**不允许默认页面加载即自动填充。**

### 2.2 消息协议示意

```json
{ "protocolVersion": 1, "requestId": "uuid", "type": "GET_MATCHES", "payload": { "origin": "https://example.com" } }
```

建议消息类型：`PING`、`GET_VAULT_STATUS`、`GET_MATCHES`、`GET_FILL_DATA`、`SAVE_CREDENTIAL_REQUEST`、`UPDATE_CREDENTIAL_REQUEST`、`CANCEL_REQUEST`。
禁止任意文件路径、任意 vault 命令、SQL 或 eval 类消息。响应只返回必要摘要，实际实现使用严格类型/schema 校验。

## 3. 安全要求（据 `03-架构与安全.md` §7）

| 要求 | 说明 |
| --- | --- |
| 主动触发 | 默认用户点击后才查询/填充 |
| 权限最小化 | 优先 `activeTab`；host permissions 只给必要站点 |
| Origin allowlist | Native Messaging `allowed_origins` 只允许正式扩展 ID，**不用通配符** |
| 消息校验 | schema、大小、速率、超时校验 |
| 域名匹配 | 解析 scheme/hostname/port，**不能简单 `endsWith`**；防 `example.com.evil.test`、`evil-example.com`、IDN 混淆 |
| 子域继承 | 需明确设置，默认精确主机匹配 |
| HTTP | 默认拒绝填充或逐站点显式例外 |
| 明文持久化 | 不在 extension storage/localStorage/indexedDB 持久化明文密码 |
| 秘密获取 | 用户选中凭据后才请求秘密；关闭 popup/锁定桌面/断开 bridge 后清理短期状态 |
| 锁定拒绝 | 桌面锁定时拒绝取数 |

## 4. 安装与卸载（据 `04` B3）

- Windows 安装器注册 Native Messaging host manifest；`allowed_origins` 只允许正式扩展 ID。
- 升级时验证 manifest 路径；卸载时清理注册信息但**不删除 vault**。
- 安装失败不影响桌面密码管理核心。

## 5. 与现有代码的集成点

| 集成点 | 现状 | 2.0 需要 |
| --- | --- | --- |
| 会话状态查询 | `vault:get-session`（`ipc/index.ts:174`） | 复用为 `GET_VAULT_STATUS` 的后端 |
| 凭据读取 | 渲染层 `vault-store` 持有明文 payload | 需在主进程提供**按 origin 查询摘要**的窄接口（不返回整个 payload） |
| 锁定拒绝 | `assertUnlocked`（`actions.ts:25-29`、`transfer.ts:26-28`） | 复用为 bridge 的锁定门禁 |
| 路径授权 | `paths.ts` | bridge 不得接受任意路径 |
| 域名匹配 | `url.ts` 仅导入用 | **新增**精确 host/IDN/HTTP 规则 |
| 日志 | `logger.ts` 脱敏 | bridge 事件须走白名单，禁止记录秘密 |

## 6. 测试矩阵（据 `04` B4）

Chrome/Edge stable；锁定/解锁/关闭/崩溃；bridge 未安装/版本不兼容/超时；非法 JSON/超大消息/未知类型；相似域名/IDN/跨域 iframe；同站点多账号；用户取消；popup 关闭清理；扩展重装和桌面升级。**必须 headed browser 验收完整链路。**

## 7. 审计结论与阻塞项

- 扩展链路**未实现**，不得声称“扩展填充链路完成”。
- 阶段 4（bridge）依赖阶段 0/1 通过；阶段 5（扩展）依赖阶段 4 通过。
- 待用户决策：扩展是否本期实现；域名匹配默认精确 host 还是子域继承；HTTP 是否默认拒绝。