# 浏览器智能填充 · 技术设计

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **文档状态**：待实现
- **上游依据**：`docs/features/smart-autofill/REQUIREMENTS.md`、`AGENTS.md` §2 分层约束

---

## 1. 设计目标

把填充入口从 popup 前移到页面内，同时把主进程的站点校验补上。三项约束贯穿全程：

1. content script **不持有**主密码、KEK、DEK，也不接触 `.vault`；
2. 所有密码获取必须经主进程，主进程必须复核 origin；
3. 不自动填充、不提交表单。

---

## 2. 现有链路的两个硬约束

**(1) content script 不能直接连 Native Messaging。**

`chrome.runtime.connectNative` 只在扩展页面与 service worker 中可用，content script 没有该能力。因此必须新增 background service worker 做中转。

**(2) 现有构建只产出 `popup` 与 `content` 两个入口。**

`vite.extension.config.ts` 的 rollup input 只有 `popup.html`；`vite.extension-content.config.ts` 产出 `content.js`。新增 background 需要第三个入口。

---

## 3. 模块划分

### 3.1 新增 `extension/background.ts`

MV3 service worker，两个职责：注册 content script、中转桥接请求。

```ts
const CONTENT_SCRIPT_ID = 'keynest-content'

/** 注册幂等：先查后注册，重复调用不产生第二份脚本。 */
export async function ensureContentScriptRegistered(
  scripting: ScriptingApi,
  scope?: RegisterScope
): Promise<void> {
  const existing = await scripting.getRegisteredContentScripts({ ids: [CONTENT_SCRIPT_ID] })
  if (existing.length > 0) return
  await scripting.registerContentScripts([
    {
      id: CONTENT_SCRIPT_ID,
      matches: ['http://*/*', 'https://*/*'],
      js: ['content.js'],
      runAt: 'document_idle',
      allFrames: false
    }
  ])
}
```

`allFrames: false` 是刻意的：本阶段不处理 iframe 内填充，注入到子帧只会增加暴露面。

失败处理：`registerContentScripts` 抛错时**不阻断扩展**，只记录日志。popup 的手动填充不依赖注册结果。

### 3.2 新增 `extension/lib/bridge-router.ts`

在 service worker 内运行，把 content script 的 `chrome.runtime.sendMessage` 转成 `BridgeClient.request`。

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

返回结构直接复用桥接的 `Result<T>`，content script 不重新解析协议信封。

`origin` 由 content script 从 `location.origin` 取，background 只做转发；**真正的校验在主进程**，background 不重复实现匹配规则。

### 3.3 新增 `extension/lib/inline-prompt.ts`

浮层的构建与状态机。用 `attachShadow({ mode: 'open' })` 隔离样式，controller 持有对 shadow root 的私有引用。

> 曾用 closed 模式，但 Playwright 无法定位 closed shadow root 内部节点，扩展 E2E 无法断言浮层内容。改用 open 后，页面脚本可读取的内部只有凭据名与用户名——两者都不含秘密，密码从不进入浮层。

```ts
export interface PromptCandidate {
  credentialId: string
  credentialName: string
  itemId?: string
  itemName: string
  username: string
}

export type PromptState =
  | { kind: 'hidden' }
  | { kind: 'list'; candidates: PromptCandidate[] }
  | { kind: 'notice'; message: string }
  | { kind: 'busy' }

export interface PromptController {
  showList(candidates: PromptCandidate[]): void
  showNotice(message: string): void
  hide(): void
  readonly state: PromptState
}
```

设计上把「状态」与「DOM」分开：`state` 是公开只读的，单元测试断言状态转换即可，不必解析 shadow DOM。

> **2026-12-30 修订**：删除 `entry` 状态与 `showEntry`。聚焦命中后直接 `showList`，不再需要中间入口；锁定也不再显示提示（`showNotice` 只用于点选后的失败反馈）。

定位由纯函数 `resolveAnchorRect(field, panel, viewport)` 计算：宽度固定 280px（`resolvePanelWidth`，视口过窄时收窄到视口减两侧留白），按「右侧 → 左侧 → 上方 → 下方」的顺序选择位置，侧边放置时与字段顶部对齐并按视口上下边界平移。浏览器原生密码管理器下拉始终在字段正下方且盖在页面之上，页面内元素无法遮挡，所以只有落在字段侧面才能真正避免两个下拉叠在一起；跟随字段宽度的面板在居中表单两侧都放不下，只能退回下方，等于没改。控制器先定宽、测得浮层高度后再定位，并在锚点滚动/窗口缩放时重算。

品牌头部用 `extension/public/icons/icon-48.png?inline` 内联成 data URI（约 6.3KB）渲染 20px 图标，不引用 `chrome-extension://` 地址——manifest 未声明 `web_accessible_resources`，页面 CSP 也可能拦掉注入图片。配色取自 `src/renderer/src/theme/tokens.ts` 浅色 Token，主题色 `#B98743` 只用于顶部 2px 强调线与图标。浮层固定浅色。

浮层内**只放凭据名与用户名，绝不放密码**。密码只在用户点击候选后，经 background → 主进程 → background → content script 的链路取得，并立即写入输入框，不进入浮层。

### 3.4 改 `extension/lib/content-script.ts`

新增三件事，都不改变既有的填充与字段捕获逻辑：

```ts
/** 账号框与密码框都触发；列表已展开或查询在途时不重复查询，收起后可再次唤出。 */
export function attachInlineFillTrigger(options: {
  doc: Document
  sendMessage: (message: InlineRequest) => Promise<Result<unknown>>
}): () => void
```

字段判定复用 `findFillTargets(doc)`：只有会被写入的那个账号框或密码框才触发，先按 `password/text/email/tel` 过滤再查询，避免每次点击都全量扫描页面。

去重策略：记录当前字段与在途请求（`current` / `pending`）。同一字段重复 `focusin` 或在途时不再查询；列表收起后 `current` 清空，再点同一字段会重新查询。同时监听 `focusin` 与 `pointerdown`——只监听 `focusin` 时，点选填充后焦点仍在字段内，用户再点同一个框不会触发，表现为「第二次点不出来」。

> **2026-12-30 修订**：触发范围从 `input[type=password]` 扩大到账号框与密码框；锁定（`E_LOCKED`）与无匹配、宿主未运行一样静默处理，不再显示解锁提示。

origin 解析失败（如 `about:blank`、`chrome://`）时不发请求。

### 3.5 改 `extension/public/manifest.json`

```json
{
  "background": { "service_worker": "background.js" },
  "permissions": ["nativeMessaging", "scripting"],
  "host_permissions": ["http://*/*", "https://*/*"]
}
```

不新增权限，不添加 `content_scripts` 字段。

### 3.6 改 `src/shared/types/bridge.ts` 与 schemas

**(1) `BridgeMatch` 增加账号项摘要**

```ts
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
  /** 前 10 个账号项摘要；不含密码、PIN、卡号与备注。 */
  items: BridgeMatchItem[]
}
```

上限常量 `BRIDGE_MATCH_ITEMS_LIMIT = 10` 放在 `src/shared/constants.ts`。

**(2) `GET_FILL_DATA` 增加必填 `origin`**

```ts
export const getFillDataPayloadSchema = z
  .object({
    credentialId: z.string().min(1).max(128),
    itemId: z.string().min(1).max(128).optional(),
    origin: z.string().min(1).max(2048)
  })
  .strict()
```

**(3) 协议版本升到 2**

`BRIDGE_PROTOCOL_VERSION = 2`。主进程现有的 `request.protocolVersion !== BRIDGE_PROTOCOL_VERSION` 检查会把旧扩展挡在外面。

### 3.7 改 `src/main/services/browser-bridge.ts`

`handleGetFillData` 增加一次站点复核：

```ts
const credential = payload.credentials.find((item) => item.id === parsed.data.credentialId)
if (!credential) return fail(requestId, 'E_NOT_FOUND')
if (!isSiteMatch(credential.url, parsed.data.origin)) return fail(requestId, 'E_INVALID_MESSAGE')
```

`isSiteMatch` 内部会处理非法 origin、仿冒域名、端口差异，不匹配一律拒绝。

`handleGetMatches` 的 `toBridgeMatch` 增加 `items` 摘要（截断到上限）。

---

## 4. 消息流

```
用户聚焦/点击账号框或密码框
  └─> content script（document_idle 注入）
        ├─ origin = location.origin
        ├─ chrome.runtime.sendMessage({ type: KEYNEST_INLINE_MATCHES, origin })
        └─ background：bridgeClient.request('GET_MATCHES', { origin })
              └─ connectNative → 主进程
                    ├─ 会话非 unlocked → E_LOCKED
                    └─ matchCredentials(payload.credentials, origin)
                          → { matches: [{ ..., items }] }
        └─ 有匹配 → 字段下方直接展开候选列表（品牌头部 + 凭据名 + 账号项名 + 用户名）
                          无匹配/锁定/未运行 → 什么都不做

用户点击某个候选
  └─> chrome.runtime.sendMessage({ type: KEYNEST_INLINE_FILL, origin, credentialId, itemId })
        └─ background：bridgeClient.request('GET_FILL_DATA', { credentialId, itemId, origin })
              └─ 主进程：协议版本检查 → zod 校验 → 会话检查
                    → 找到凭据 → isSiteMatch(credential.url, origin)
                    → 不匹配：E_INVALID_MESSAGE（不含任何字段）
                    → 匹配：返回 { username, password }
        └─ content script：applyFill(document, { username, password })
              └─ 原生 setter + input/change 事件；不提交表单

浮层收起（点击别处 / Esc / 填充完成）
```

---

## 5. 关键取舍

| 议题 | 结论 | 理由 |
| --- | --- | --- |
| 为什么必须有 service worker | content script 无法 `connectNative` | Chrome 权限模型决定，无替代方案 |
| 注册幂等用查后注册 | `getRegisteredContentScripts` + `registerContentScripts` | 重复注册会重复注入，产生两个浮层 |
| 为什么 `allFrames: false` | 本阶段不做 iframe 填充 | 缩小暴露面，减少跨帧校验问题 |
| 浮层为何用 open shadow root | 需要 Playwright 能定位内部节点做 E2E；暴露面仅凭据名与用户名 | 降低被伪造点击与内容读取的风险 |
| origin 由谁校验 | 主进程 | 扩展侧任何代码都可能被篡改，只有主进程可信 |
| 为何升级协议版本 | `GET_FILL_DATA` 契约变了 | 静默接受旧请求会绕过新增的 origin 校验 |
| 多账号如何呈现 | `GET_MATCHES` 附带 items 摘要 | 避免每个凭据再发一次请求；摘要不含秘密 |
| popup 是否也传 origin | 是 | `GET_FILL_DATA` 改为必填后，popup 必须同步；这也让 popup 路径同样受站点校验保护 |

---

## 6. 测试策略

| 层级 | 对象 | 断言要点 |
| --- | --- | --- |
| 单元 | `ensureContentScriptRegistered` | 已注册时不重复注册；未注册时注册一次；抛错时不影响调用方 |
| 单元 | `buildTrayMenu` 式的候选映射 | `toBridgeMatch` 输出 items 摘要、截断到 10、不含密码字段 |
| 单元 | 浮层状态机 | `hidden → list → hidden` 的转换；无匹配时不显示列表；点击锚点不关闭 |
| 单元 | 字段触发 | 账号框与密码框都触发、无关输入框不触发；重复聚焦与在途请求不重复查询；收起后可再次唤出 |
| 单元 | 浮层定位 | `resolveAnchorRect` 四种落位：右侧、右侧不足转左、两侧不足转上、都不可用退回下方；视口边界夹紧 |
| 单元 | 品牌头部 | 头部显示应用名与「N 个账号」；图标为 data URI，不引用扩展 URL |
| 单元 | `handleGetFillData` | origin 不匹配返回 `E_INVALID_MESSAGE` 且响应无字段；仿冒域名被拒 |
| 单元 | 协议版本 | 版本不等于 2 的请求被拒 |
| 集成 | 桥接契约 | popup 与 content script 两条路径都能取到数据 |
| 扩展 E2E | 真实 Chrome | 加载扩展 → 打开本地登录页 → 聚焦密码框 → 直接出现候选列表 → 点击候选 → 输入框被写入 |

扩展 E2E 需要 `npm run test:e2e:extension`，会执行 `electron-builder --win --dir` 打包，耗时远高于常规 E2E。

---

## 7. 回退方案

- 注册失败：`ensureContentScriptRegistered` 抛错时忽略，popup 手动填充不受影响。
- 浮层渲染异常：catch 后隐藏浮层，不影响页面。
- 主进程 origin 校验导致的误拒：属于安全优先的预期行为，用户可回到 popup 手动填充（同样受校验保护）。
- 旧扩展：协议版本不匹配会直接报错，提示用户更新，不做兼容降级——静默兼容会留下不校验 origin 的路径。

---

## 8. 不做的事

- 不实现自动填充、表单提交。
- 不处理 iframe。
- 不新增权限，不添加 `content_scripts` 静态声明。
- 不修改 `SAVE_CREDENTIAL` 的「转发给桌面端界面」模型。
- 不实现密码更新检测（D4）。
- 不给扩展图标加 badge 计数。
