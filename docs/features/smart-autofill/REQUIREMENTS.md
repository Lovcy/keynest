# 浏览器智能填充 · 需求文档

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **文档状态**：需求已确认，待写技术设计
- **上游依据**：`docs/roadmap/KEYNEST_2.0_ROADMAP.md` §6、`AGENTS.md` §1/§2、`docs/REQUIREMENTS.md` v0.2
- **对应 OpenSpec change**：待创建（`add-smart-autofill`）

---

## 1. 背景

现有扩展只能「用户点开图标 → 在 popup 里选一条 → 点填充」。用户在登录页必须先意识到要打开扩展、找到图标、再在 popup 里挑账号，多账号站点尤其繁琐。

本增量把填充入口前移到页面本身：注入一个常驻 content script，在用户与登录字段交互时直接在页面内浮层里列出当前站点的候选账号。**填充仍然只发生在用户明确点击之后**，不自动填充、不提交表单。

> **2026-12-30 修订**：候选选择从「聚焦后出现「钥匣 · N」入口、再点一次展开」改为「聚焦即直接展示候选列表」，触发范围从仅密码框扩大到登录表单的账号框与密码框，浮层定位改为贴在字段下方并与字段等宽，并在顶部增加品牌头部。锁定状态下不再显示任何提示。

本阶段同时修掉一个既有缺陷：主进程 `GET_FILL_DATA` 目前只按 `credentialId` 取密码，不校验站点。

---

## 2. 现状（实测，非文档转述）

| 维度 | 实测结论 | 证据 |
| --- | --- | --- |
| 扩展形态 | MV3，`minimum_chrome_version: 114` | `extension/public/manifest.json:3` |
| 权限 | 仅 `nativeMessaging`、`scripting`；`host_permissions` 覆盖全部 http/https | `manifest.json:7-8` |
| 静态 content script | **无**，`manifest.json` 没有 `content_scripts` 字段 | 同上 |
| background | **无** service worker | 同上 |
| 注入方式 | 用户点 popup 内按钮时才 `chrome.scripting.executeScript({ files: ['content.js'] })` | `extension/popup.ts:30`、`:46` |
| 填充流程 | popup 取活动标签页 origin → `GET_MATCHES` → 用户选 → `GET_FILL_DATA` → 注入并写值 | `popup-controller.ts:40-92` |
| 站点匹配 | scheme + hostname 精确相等 + 有效端口相等；不用 `endsWith`，不做子域继承 | `src/shared/site-matching.ts:74` |
| 主进程二次校验 | **`GET_FILL_DATA` 不校验站点** | `browser-bridge.ts:118-140` |
| 匹配摘要 | `BridgeMatch` 只有 `credentialId`/`name`/`type`/`username`/`itemCount`，**不含账号项列表** | `src/shared/types/bridge.ts:51` |
| 协议版本 | `BRIDGE_PROTOCOL_VERSION = 1`，主进程严格比对，不等即拒 | `src/shared/constants.ts:27`、`browser-bridge.ts:181` |
| 扩展构建 | `vite.extension.config.ts` 只构建 `popup.html`；content script 由 `vite.extension-content.config.ts` 单独构建 | `package.json:16` |
| 页面内 UI | 无浮层、无 badge、无自动触发 | 全仓库无相关代码 |

---

## 3. 目标

1. 用户在登录页聚焦账号框或密码框时，若当前站点有匹配凭据，字段下方直接出现候选列表。
2. 候选列表列出凭据与账号项，用户点选后完成填充。
3. 全程不自动填充、不提交表单、不读取登录表单以外的页面内容。
4. 主进程在返回密码前复核站点，杜绝跨站取密。
5. 桌面端未解锁时给出明确引导，而不是静默失败。

---

## 4. 术语

| 术语 | 定义 |
| --- | --- |
| 常驻 content script | 通过 `chrome.scripting.registerContentScripts` 在运行时注册的脚本，页面加载即注入，不写在 manifest 的 `content_scripts` 字段里。 |
| 浮层 | 由 content script 创建的页面内 UI，使用 Shadow DOM 隔离样式。 |
| 匹配凭据 | 经 `isSiteMatch` 判定与当前页面 origin 精确匹配的凭据。 |
| 账号项 | 一条凭据下的单个账号（`CredentialItem`），含用户名与密码。 |

---

## 5. 已确认决策（2026-12-28 用户确认）

| 编号 | 决策 | 结论 |
| --- | --- | --- |
| D1 | content script 注入方式 | **动态注册**（`chrome.scripting.registerContentScripts`），页面加载即注入 |
| D2 | 触发时机 | 用户**聚焦账号框或密码框**时（2026-12-30 修订，原为仅密码框） |
| D3 | 候选选择位置 | **页面内浮层**（Shadow DOM 隔离） |
| D4 | 密码更新检测 | **本阶段不做** |

D1 放宽了原有「不声明静态 content script」的约束，`AGENTS.md` 的边界描述将同步改写。

---

## 6. 功能需求

### FR-SA-001 运行时注册 content script

扩展 SHALL 在运行时通过 `chrome.scripting.registerContentScripts` 注册 content script，注册 SHALL 幂等：重复调用不产生重复注册、不重复注入。

脚本 SHALL NOT 写在 `manifest.json` 的 `content_scripts` 字段里。

#### Scenario: 首次安装后注入
- **WHEN** 扩展安装完成并首次运行
- **THEN** 后续打开的 http(s) 页面都加载该脚本

#### Scenario: 重复注册
- **WHEN** 注册逻辑被再次触发（如 service worker 重启）
- **THEN** 脚本不会重复注入，页面内不会出现两个浮层

#### Scenario: 注册失败
- **WHEN** 注册抛出异常
- **THEN** 扩展其余功能（popup 手填、保存）仍可用，失败只记录在扩展侧日志

### FR-SA-002 聚焦登录字段时检测

脚本 SHALL 只在用户与**会被填充的那个账号框或密码框**交互（获得焦点或点击）时才向主进程查询匹配凭据。字段判定 SHALL 复用 `fill-fields` 的定位规则。页面加载、滚动、输入其他字段时 SHALL NOT 发起任何桥接查询。

#### Scenario: 聚焦密码框触发查询
- **WHEN** 用户点击或聚焦登录表单中的密码输入框
- **THEN** 扩展按当前页面 origin 查询匹配凭据

#### Scenario: 聚焦账号框触发查询
- **WHEN** 用户点击或聚焦登录表单中的账号输入框（文本、邮箱、电话类型）
- **THEN** 扩展按当前页面 origin 查询匹配凭据

#### Scenario: 非登录字段不触发
- **WHEN** 用户聚焦搜索框等不在登录表单内的普通输入框
- **THEN** 不发起任何桥接请求，页面内不出现列表

#### Scenario: iframe 内不触发
- **WHEN** 密码框位于 iframe 中
- **THEN** 顶层文档的脚本不介入；本阶段不处理 iframe 内填充

#### Scenario: 无匹配时不打扰
- **WHEN** 当前站点没有任何匹配凭据
- **THEN** 页面内不出现任何入口或提示

### FR-SA-003 页面内候选列表

检测到匹配时，脚本 SHALL 直接展开候选列表，不要求用户先点击任何中间入口。列表使用紧凑固定宽度（280px），贴在字段侧边：优先右侧，右侧不足时改到左侧，两侧都不足时放到上方，最后才放到下方——浏览器原生密码下拉始终占据字段下方，侧边优先可避免两者重叠。

列表顶部 SHALL 显示品牌头部：应用图标、应用名称「钥匣 · KeyNest」与当前账号数量，并以应用主题色（香槟金 `#B98743`）作为唯一强调色。

浮层 SHALL 使用 Shadow DOM 隔离样式，不修改页面既有样式，不遮挡被聚焦的字段。

#### Scenario: 直接展示候选
- **WHEN** 检测到 N 条匹配
- **THEN** 字段右侧（空间不足时左侧/上方）立即出现候选列表，每项显示凭据名称与账号用户名

#### Scenario: 品牌头部
- **WHEN** 列表展开
- **THEN** 顶部显示应用图标、名称与「N 个账号」

#### Scenario: 再次唤出
- **WHEN** 列表已收起，用户再次点击同一字段
- **THEN** 列表重新显示；已展开或查询在途时不重复发起查询

#### Scenario: 收起
- **WHEN** 用户点击浮层外部或按 Esc
- **THEN** 浮层收起，页面状态不变

#### Scenario: 样式隔离
- **WHEN** 页面存在全局 `input`/`button` 等通配样式
- **THEN** 浮层外观不受影响

### FR-SA-004 用户点选后填充

脚本 SHALL 只在用户点击某条候选后请求密码并写入输入框。写值 SHALL 复用现有 `fill-fields` 的原生 setter 与事件派发逻辑，确保 React 等受控组件能感知变更。

#### Scenario: 点击候选后填充
- **WHEN** 用户点击候选中的某一项
- **THEN** 用户名与密码被写入对应输入框，浮层收起

#### Scenario: 页面无密码框
- **WHEN** 用户点击候选时页面上已不存在可用密码框
- **THEN** 不写入任何值，浮层提示填充失败

#### Scenario: 不提交表单
- **WHEN** 填充完成
- **THEN** 不触发表单提交、不点击任何按钮、不模拟回车

### FR-SA-005 多账号候选

一条凭据若有多个账号项，候选列表 SHALL 把每个账号项作为独立一行展示，用户选择的是「某条凭据的某个账号项」。

#### Scenario: 多账号展开
- **WHEN** 某凭据含 3 个账号项
- **THEN** 浮层为该凭据显示 3 行，每行显示账号项名称与用户名

#### Scenario: 账号项超出上限
- **WHEN** 某凭据的账号项超过返回上限
- **THEN** 只展示前 N 项，不截断凭据本身

### FR-SA-006 桌面端不可用时保持安静

桌面端未运行、密码库处于锁定/未打开状态、或当前站点无匹配凭据时，页面内 SHALL NOT 出现任何入口、列表或提示。用户需先在桌面端解锁并重新与字段交互。

#### Scenario: 桌面端未运行
- **WHEN** Native Messaging 连接失败或宿主未运行
- **THEN** 页面内不出现任何内容，不弹错误提示

#### Scenario: 已锁定
- **WHEN** 桌面端运行但会话为 `locked`，用户与登录字段交互
- **THEN** 页面内不出现任何内容，不列出凭据，也不显示解锁提示

#### Scenario: 欢迎页 / 未打开密码库
- **WHEN** 会话为 `welcome` 或 `boot`
- **THEN** 与已锁定同样处理

### FR-SA-007 主进程站点二次校验

主进程 SHALL 在处理 `GET_FILL_DATA` 时校验 `origin` 字段，并用 `isSiteMatch` 复核目标凭据与该 origin 匹配。不匹配 SHALL 返回 `E_INVALID_MESSAGE`，且 SHALL NOT 返回任何字段。

`GET_FILL_DATA` 的 `origin` SHALL 为必填。

#### Scenario: 跨站取密被拒
- **WHEN** 请求携带的 `origin` 与凭据网址不匹配
- **THEN** 返回 `E_INVALID_MESSAGE`，响应中不含用户名与密码

#### Scenario: 仿冒域名
- **WHEN** 凭据网址为 `https://example.com`，请求 origin 为 `https://example.com.evil.test`
- **THEN** 判定不匹配，请求被拒

#### Scenario: 合法匹配
- **WHEN** origin 与凭据网址精确匹配
- **THEN** 正常返回用户名与密码

### FR-SA-008 协议版本升级

`GET_FILL_DATA` 的 payload 契约变更 SHALL 伴随 `BRIDGE_PROTOCOL_VERSION` 升级。版本不一致的请求 SHALL 被拒绝。

#### Scenario: 旧扩展配新主程序
- **WHEN** 扩展协议版本低于主程序
- **THEN** 请求被拒，扩展提示需要更新扩展

---

## 7. 非功能需求

| 编号 | 要求 |
| --- | --- |
| NFR-SA-001 | 浮层由纯函数构建，输入候选列表即可渲染，可单元测试 |
| NFR-SA-002 | content script 与桥接客户端之间通过 chrome.runtime 消息中转，不直接 `connectNative` |
| NFR-SA-003 | 单次聚焦最多发起一次桥接请求，不轮询、不debounce 之外的重试 |
| NFR-SA-004 | 浮层不引入任何第三方 UI 依赖 |
| NFR-SA-005 | 页面标题、URL、表单内容不进入扩展日志 |

---

## 8. 范围外

- **密码更新检测**（D4）：登录页输入了新密码时提示更新已存凭据。
- 自动填充、自动提交表单。
- iframe 内填充。
- 非密码输入框（如银行卡号、PIN 专用字段）的智能识别。
- 页面内保存新凭据（仍走 popup 的「保存到钥匣」）。
- 修改 `SAVE_CREDENTIAL` 的转发模型（仍由桌面端界面落盘）。
- 键盘快捷键唤起浮层。
- 扩展图标 badge 计数。

---

## 9. 验收标准

1. 扩展安装后，打开任意 http(s) 页面不会自动查询、不会自动填充。
2. 聚焦账号框或密码框且站点有匹配时，字段下方直接展开候选列表，列表宽度跟随字段。
3. 聚焦非登录字段、无匹配、或桌面端未运行/已锁定时，页面内无任何变化。
4. 列表每条候选显示凭据名与用户名，多账号凭据显示多行；顶部显示应用图标、名称与账号数量。
5. 点击候选后用户名与密码写入输入框，页面上的受控组件能感知变更。
6. 填充后不提交表单、不触发任何按钮点击。
7. 桌面端未运行或已锁定时，页面内不出现列表、入口或解锁提示。
8. 伪造 origin 的 `GET_FILL_DATA` 请求被主进程拒绝，响应不含密码。
9. 仿冒域名（`example.com.evil.test`）不会命中 `example.com` 的凭据。
10. 旧版本扩展与新主程序通信时被协议版本检查拒绝。
11. `npm run verify` 全绿；扩展单元测试与扩展 E2E 通过。

---

## 10. 风险

| 编号 | 风险 | 影响 | 缓解 |
| --- | --- | --- | --- |
| R-SA-1 | 常驻脚本注入每个页面，暴露扩展存在 | 页面可探测到扩展 | 脚本不查询、不通信，直到登录字段被聚焦或点击 |
| R-SA-2 | 浮层被页面脚本伪造点击或覆盖 | 可能诱使用户填充到错误字段 | Shadow DOM 样式隔离 + 点击只接受用户真实事件 + 主进程校验 origin；浮层内不含密码 |
| R-SA-3 | 动态注册在部分 Chrome 版本行为差异 | 注入失败 | 注册失败降级为 popup 手动填充，不影响核心功能 |
| R-SA-4 | 协议升级导致旧扩展失效 | 升级后扩展不可用 | 扩展随安装包分发，同版本升级；界面提示更新 |
| R-SA-5 | 主进程新增 origin 校验后，旧调用方（popup）未传 origin | 手填流程被拒 | popup 与 content script 同步传 origin，契约测试覆盖 |
