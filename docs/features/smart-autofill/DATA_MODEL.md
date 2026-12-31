# 浏览器智能填充 · 数据模型

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **文档状态**：待实现

---

## 1. 范围

本阶段变更的是**扩展与主进程之间的桥接协议**，不涉及任何持久化数据：

| 数据载体 | 是否变更 |
| --- | --- |
| `.vault` 容器与 `VaultPayload` | 不变 |
| `settings.json` | 不变 |
| 扩展本地存储 | 不使用 |
| 桥接协议（进程间消息） | **变更**：协议版本、两个 payload 结构、一个响应结构 |
| 扩展内部消息（background ↔ content script） | **新增**两种消息类型 |

---

## 2. 协议版本

| 项 | 变更前 | 变更后 |
| --- | --- | --- |
| `BRIDGE_PROTOCOL_VERSION` | `1` | `2` |
| 位置 | `src/shared/constants.ts:27` | 同 |

升级原因：`GET_FILL_DATA` 的 payload 新增必填 `origin`，`GET_MATCHES` 的响应新增 `items`。旧扩展发来的请求缺字段，若仍被接受就会绕过站点校验。

主进程现有的版本检查保持不变：

```ts
if (request.protocolVersion !== BRIDGE_PROTOCOL_VERSION) { /* 拒绝 */ }
```

---

## 3. 变更一：`BridgeMatch` 增加账号项摘要

```ts
/** 账号项摘要；不含密码、PIN、卡号与备注。 */
export interface BridgeMatchItem {
  itemId: string
  name: string
  username: string
}

export interface BridgeMatch {
  credentialId: string
  name: string
  type: CredentialType
  username: string
  itemCount: number
  /** 前 N 个账号项摘要。 */
  items: BridgeMatchItem[]
}
```

| 属性 | 值 |
| --- | --- |
| 数组上限 | `BRIDGE_MATCH_ITEMS_LIMIT = 10`（`src/shared/constants.ts`） |
| 排序 | 与凭据内账号项顺序一致，默认项在前 |
| 是否含秘密 | 否。`username` 是登录名，不是秘密；不含密码、PIN、卡号、备注、密码历史 |

`itemCount` 保留原有语义（账号项总数），因此当 `itemCount > items.length` 时调用方可知被截断。

---

## 4. 变更二：`GET_FILL_DATA` 的 payload

```ts
export const getFillDataPayloadSchema = z
  .object({
    credentialId: z.string().min(1).max(128),
    itemId: z.string().min(1).max(128).optional(),
    origin: z.string().min(1).max(2048)   // 新增，必填
  })
  .strict()
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `credentialId` | 是 | 目标凭据 |
| `itemId` | 否 | 目标账号项；缺省时用默认项，与现有行为一致 |
| `origin` | **是** | 发起请求的页面 origin，主进程用它复核站点 |

`origin` 的取值来自 `location.origin`（扩展侧）或 popup 中解析出的标签页 origin。它是**待校验的声明**，不是可信输入——主进程必须用 `isSiteMatch` 重新判定。

---

## 5. 变更三：`GET_MATCHES` 的响应

响应结构 `MatchesResult` 不变，但其中每个 `BridgeMatch` 多了 `items` 字段。请求 payload 不变，仍是：

```ts
export const getMatchesPayloadSchema = z.object({ origin: z.string().min(1).max(2048) }).strict()
```

---

## 6. 新增：扩展内部消息

content script 与 background 之间的消息**不经过主进程协议**，是 Chrome 扩展内部通道，但仍采用与桥接一致的 `Result<T>` 形状，便于复用错误处理。

```ts
export const INLINE_MATCHES_MESSAGE = 'KEYNEST_INLINE_MATCHES'
export const INLINE_FILL_MESSAGE = 'KEYNEST_INLINE_FILL'

export interface InlineMatchesRequest {
  type: typeof INLINE_MATCHES_MESSAGE
  origin: string
}

export interface InlineFillRequest {
  type: typeof INLINE_FILL_MESSAGE
  origin: string
  credentialId: string
  itemId?: string
}
```

| 消息 | 方向 | 载荷 | 返回 |
| --- | --- | --- | --- |
| `KEYNEST_INLINE_MATCHES` | content script → background | `{ origin }` | `Result<MatchesResult>` |
| `KEYNEST_INLINE_FILL` | content script → background | `{ origin, credentialId, itemId? }` | `Result<FillDataResult>` |

background 只做转发，不解析 origin、不做匹配判断。

**页面脚本无法伪造这两条消息**：`chrome.runtime.onMessage` 只接收来自本扩展上下文的消息，网页的 `window.postMessage` 不进入该通道。

---

## 7. 浮层状态机

```ts
export type PromptState =
  | { kind: 'hidden' }
  | { kind: 'entry'; count: number }
  | { kind: 'list'; candidates: PromptCandidate[] }
  | { kind: 'notice'; message: string }
  | { kind: 'busy' }

export interface PromptCandidate {
  credentialId: string
  credentialName: string
  itemId?: string
  itemName: string
  username: string
}
```

状态转换：

```
hidden ──(有匹配)──> entry ──(点击入口)──> list ──(点击候选)──> busy ──(填充完成)──> hidden
  │                    │                     │
  │                    └────(点击别处/Esc)────┴────────────────────────────────────> hidden
  └──(无匹配 / 桌面端未运行)───────────────────────────────────────────────────────> hidden

任意状态 ──(E_LOCKED)──> notice（「请先在钥匣桌面端解锁」）──> 点击别处 ──> hidden
```

`PromptCandidate` 是从 `BridgeMatch` + `BridgeMatchItem` 拍平后的展示结构，一行业务对应一个账号项。

---

## 8. 错误码

不新增错误码，全部复用既有定义：

| 错误码 | 触发条件 | 浮层表现 |
| --- | --- | --- |
| `E_LOCKED` | 会话非 `unlocked` | 提示「请先在钥匣桌面端解锁」 |
| `E_APP_NOT_RUNNING` | Native Messaging 宿主未运行 | 不显示入口（入口阶段就失败） |
| `E_INVALID_MESSAGE` | origin 与凭据不匹配、payload 校验失败 | 提示「填充失败，请重试」 |
| `E_NOT_FOUND` | 凭据或账号项不存在 | 提示「凭据已不存在」，并重新查询一次列表 |
| `E_INTERNAL` | 主进程未预期异常 | 提示「填充失败，请重试」 |

固定文案来自 `src/shared/error-codes.ts`，扩展侧不自行拼接包含凭据信息的错误文本。

---

## 9. 不变的部分

- `BridgeRequest` / `BridgeResponse` 信封结构不变。
- `GET_VAULT_STATUS`、`GET_TAGS`、`SAVE_CREDENTIAL` 的 payload 与响应不变。
- `SAVE_CREDENTIAL` 仍不落盘，由主进程转发给桌面端界面。
- content script 既不持久化任何内容，也不写 `chrome.storage`。

---

## 10. 迁移与兼容

本阶段没有持久化数据，因此没有迁移脚本。唯一的兼容问题是扩展与主程序的版本配对：

| 组合 | 行为 |
| --- | --- |
| 新扩展 + 新主程序 | 正常 |
| 旧扩展 + 新主程序 | 协议版本 1 ≠ 2，请求被拒；popup 与浮层都会看到错误提示 |
| 新扩展 + 旧主程序 | 主程序不认识 `origin` 之外的差异，但它是 `.strict()` 校验——旧主程序的 `getFillDataPayloadSchema` 会拒绝多余字段，请求失败 |

因此扩展必须随安装包一起升级，这与现有的分发方式一致（扩展随安装包分发，由桌面端注册 Native Messaging host）。
