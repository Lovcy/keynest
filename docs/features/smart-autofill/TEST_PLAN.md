# 浏览器智能填充 · 测试计划

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **文档状态**：待实现
- **门禁**：`npm run verify` 全绿 + 扩展单元测试 + 扩展 E2E + §6 人工实测有真实记录

---

## 1. 分层

| 层 | 覆盖内容 | 执行方式 |
| --- | --- | --- |
| 单元（主进程） | `GET_FILL_DATA` 的 origin 校验、`items` 摘要截断、协议版本 | `npm run test` |
| 单元（扩展） | 注册幂等、焦点触发、浮层状态机、消息构造 | `npm run test` |
| 单元（共享） | `isSiteMatch` 回归、`toBridgeMatch` 映射 | `npm run test` |
| 扩展 E2E | 真实 Chrome 加载扩展，覆盖注入、聚焦、浮层、填充全链路 | `npm run test:e2e:extension` |
| 人工实测 | 浮层视觉、真实站点行为、锁定态引导 | 见 §6 |

扩展 E2E 依赖 `electron-builder --win --dir` 打包，单轮耗时明显高于常规 E2E，不计入 `npm run verify` 门禁。

---

## 2. 主进程与共享层单元测试

### 2.1 `src/test/unit/main/browser-bridge.test.ts`（扩展现有文件）

| 编号 | 用例 | 断言 |
| --- | --- | --- |
| TP-BR-001 | `GET_FILL_DATA` 携带匹配 origin | 返回 `username` 与 `password` |
| TP-BR-002 | `GET_FILL_DATA` 携带不匹配 origin | 返回 `E_INVALID_MESSAGE`，响应**不含** `data` 字段 |
| TP-BR-003 | 仿冒域名 `example.com.evil.test` | 同上，判定不匹配 |
| TP-BR-004 | 不同端口 | 判定不匹配 |
| TP-BR-005 | `origin` 缺失 | zod 校验失败，返回 `E_INVALID_MESSAGE` |
| TP-BR-006 | 协议版本为 1 | 请求被拒 |
| TP-BR-007 | `GET_MATCHES` 返回 `items` | 含 `itemId`/`name`/`username`，不含密码字段 |
| TP-BR-008 | 账号项超过 10 个 | `items` 截断到 10，`itemCount` 保留真实总数 |
| TP-BR-009 | 会话锁定 | `GET_FILL_DATA` 返回 `E_LOCKED`，不进入站点校验 |

### 2.2 `src/test/unit/shared/site-matching.test.ts`（回归）

既有用例全部保留，额外确认：

| 编号 | 用例 | 断言 |
| --- | --- | --- |
| TP-SM-001 | 子域不继承 | `login.example.com` 与 `example.com` 不匹配 |
| TP-SM-002 | 前后缀攻击 | `example.com.evil.test`、`evil-example.com` 不匹配 |
| TP-SM-003 | IDN | 同形异义字主机名不匹配 |

### 2.3 既有主进程测试（回归）

| 文件 | 原因 |
| --- | --- |
| `src/test/unit/main/bridge-safety.test.ts` | 桥接协议变更后必须保持原有安全断言 |
| `src/test/unit/main/bridge-server.test.ts` | 协议版本升级影响启动握手 |
| `src/test/unit/framework/ipc-contract.test.ts` | 本阶段不新增 IPC 通道，断言应保持不变 |

---

## 3. 扩展单元测试

### 3.1 `src/test/unit/extension/background.test.ts`（新增）

| 编号 | 用例 | 断言 |
| --- | --- | --- |
| TP-BG-001 | 未注册时调用 | `registerContentScripts` 被调用一次，参数含 `id`、`matches`、`allFrames: false` |
| TP-BG-002 | 已注册时调用 | 不再调用 `registerContentScripts` |
| TP-BG-003 | 注册抛错 | 异常被吞掉，不向上抛出 |
| TP-BG-004 | 注册参数不含 `all_frames` | 明确断言 `allFrames === false` |

### 3.2 `src/test/unit/extension/bridge-router.test.ts`（新增）

| 编号 | 用例 | 断言 |
| --- | --- | --- |
| TP-RT-001 | `KEYNEST_INLINE_MATCHES` | 转发为 `GET_MATCHES`，携带 origin |
| TP-RT-002 | `KEYNEST_INLINE_FILL` | 转发为 `GET_FILL_DATA`，携带 origin、credentialId、itemId |
| TP-RT-003 | 未知消息类型 | 返回失败，不调用桥接客户端 |
| TP-RT-004 | 桥接返回错误 | 原样透传错误码，不重新包装 |

### 3.3 `src/test/unit/extension/inline-prompt.test.ts`（新增）

| 编号 | 用例 | 断言 |
| --- | --- | --- |
| TP-IP-001 | 初始状态 | `state.kind === 'hidden'` |
| TP-IP-002 | `showEntry(3)` | `state` 为 `{ kind: 'entry', count: 3 }` |
| TP-IP-003 | `showList(...)` | 候选数量与传入一致，每项含 `credentialName` 与 `username` |
| TP-IP-004 | 浮层内容不含密码 | 渲染结果中不出现 `password` 字段值与 `type=password` 输入框 |
| TP-IP-005 | `hide()` | 回到 `hidden`，DOM 中浮层节点被移除 |
| TP-IP-006 | `showNotice()` | 显示提示文本，不含凭据信息 |
| TP-IP-007 | 重复 `showEntry` | 不产生两个浮层节点 |

### 3.4 `src/test/unit/extension/content.test.ts`（扩展现有文件）

| 编号 | 用例 | 断言 |
| --- | --- | --- |
| TP-CT-001 | 聚焦密码框 | 发起一次 `KEYNEST_INLINE_MATCHES`，origin 为当前 `location.origin` |
| TP-CT-002 | 聚焦普通文本框 | 不发起任何请求 |
| TP-CT-003 | 同一元素重复聚焦 | 只发一次请求（去重命中） |
| TP-CT-004 | 无匹配结果 | 不显示入口 |
| TP-CT-005 | `location.origin` 无法解析 | 不发起请求 |
| TP-CT-006 | 点击候选 | 发起 `KEYNEST_INLINE_FILL`，携带 `credentialId` 与 `itemId` |
| TP-CT-007 | 返回 `E_LOCKED` | 显示解锁引导文案，不显示任何凭据 |
| TP-CT-008 | 填充后 | 不调用 `form.submit()`、不触发 `requestSubmit`、不点击按钮 |

### 3.5 `src/test/unit/extension/fill-fields.test.tsx`（回归）

既有用例全部保留：原生 setter、受控组件事件派发、多密码框选择、隐藏字段跳过。

---

## 4. 扩展 E2E（`src/test/e2e-extension/`）

现有 `extension.spec.ts` 覆盖 popup 手填与保存。新增 `smart-autofill.spec.ts`：

| 编号 | 用例 | 步骤 | 断言 |
| --- | --- | --- | --- |
| TP-E2E-001 | 页面加载不自动查询 | 打开本地登录页 | 页面内无浮层；无桥接请求 |
| TP-E2E-002 | 聚焦密码框出现入口 | 聚焦密码框 | 出现「钥匣 · N」入口 |
| TP-E2E-003 | 无匹配时不出现 | 打开无匹配站点 | 无入口 |
| TP-E2E-004 | 点击入口展开候选 | 点击入口 | 列出候选，显示凭据名与用户名 |
| TP-E2E-005 | 点击候选完成填充 | 点击候选 | 用户名与密码写入输入框 |
| TP-E2E-006 | 填充不提交表单 | 填充后观察 | 表单未提交、页面未跳转 |
| TP-E2E-007 | 锁定态引导 | 锁定桌面端后聚焦 | 显示解锁引导，无凭据 |
| TP-E2E-008 | 多账号显示多行 | 使用含 3 个账号项的凭据 | 浮层显示 3 行 |
| TP-E2E-009 | iframe 内不填充 | 密码框在 iframe | 顶层不显示入口 |

E2E 需要本地起一个测试页（`example.test` 域名的等价物用 `localhost`），凭据数据用假数据。

---

## 5. 安全断言

| 编号 | 用例 | 断言 |
| --- | --- | --- |
| TP-SEC-001 | 伪造 origin | 主进程拒绝，响应无 `username`/`password` |
| TP-SEC-002 | 浮层 DOM | 浮层内不存在密码明文、无 `type="password"` 输入框 |
| TP-SEC-003 | 扩展不接触 `.vault` | 扩展源码中无文件读写 API 调用 |
| TP-SEC-004 | 扩展不持有主密码 | `bridge-client` 请求中只有 `credentialId`、`itemId`、`origin` |
| TP-SEC-005 | 日志不含页面信息 | 主进程桥接日志无 origin、域名、凭据名 |
| TP-SEC-006 | 填充不提交表单 | `submit` 与 `requestSubmit` 未被调用（spy 断言） |
| TP-SEC-007 | 协议版本拒绝 | 版本 1 的请求被拒，不返回数据 |

---

## 6. 人工实测项（必须真实执行并记录）

| 编号 | 场景 | 通过标准 |
| --- | --- | --- |
| E-001 | Chrome 加载扩展，打开真实登录页，聚焦密码框 | 密码框附近出现「钥匣 · N」入口 |
| E-002 | 多账号站点 | 浮层逐行列出账号项，选择后填充正确 |
| E-003 | 站点 CSS 很重的登录页 | 浮层样式不被页面覆盖，位置合理 |
| E-004 | 桌面端锁定后聚焦密码框 | 点击入口显示解锁引导，不显示凭据 |
| E-005 | 桌面端未启动 | 不出现入口，无弹窗报错 |
| E-006 | 填充后按回车 | 只有用户主动回车才提交，填充本身不提交 |
| E-007 | iframe 内登录框 | 顶层无入口，不填充 |
| E-008 | 右键检查元素 | 浮层无法被页面脚本通过 `shadowRoot` 访问 |

**未执行或未通过的项目必须标注「NOT RUN」或「FAIL」，不得标记为通过。**

---

## 7. 回归范围

| 范围 | 原因 |
| --- | --- |
| popup 手填与保存 | `GET_FILL_DATA` 契约变更，popup 必须同步传 origin |
| 站点匹配 | 安全核心，用例必须全绿 |
| 桥接协议与速率限制 | 协议版本升级 |
| 密码库锁定时序 | 浮层依赖锁定态判断 |
| 打包与扩展分发 | manifest 新增 `background` 字段，需确认安装包结构正确 |

---

## 8. 完成判据

- [ ] `npm run verify` 全绿
- [ ] 新增单元测试覆盖 §2–§3 全部用例
- [ ] 扩展 E2E §4 全部用例通过
- [ ] §5 安全断言全部通过
- [ ] §6 人工实测项有真实执行记录
- [ ] 回归范围 §7 无新增失败
