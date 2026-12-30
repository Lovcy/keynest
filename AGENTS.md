# AGENTS.md · 钥匣 · KeyNest 开发代理约束

本文件是 Claude Code、Codex 及其他开发代理在本仓库工作的强制约束。
Claude Code 通过根目录 `CLAUDE.md` 导入本文件。

## 0. 权威顺序与冲突处理

1. `docs/REQUIREMENTS.md` v0.2（产品需求与验收标准）。
2. `docs/TECHNICAL_DESIGN.md` 文末 “v0.2 需求修订” 节（覆盖旧章节）。
3. `docs/TECHNICAL_DESIGN.md` 其余章节（未被 v0.2 修订覆盖的部分）。
4. 本文件与 `docs/ARCHITECTURE.md`（工程约束）。
5. 现有代码与注释。

> `docs/` 不在版本控制内，上述文档只在本地存在；克隆仓库后需自行补齐。缺失时以本文件与现有代码为约束来源。

发生冲突、需求有歧义、或需要改变安全边界时：**停止并询问用户**，不要自行取舍。
不得把 v0.1 的 “站点/账号、必须填 URL” 旧模型当作实现要求。

## 1. 产品定位与不可越界项

个人凭据工作台 = 无需部署、无服务器、无数据库的本地桌面应用。

禁止引入：

- 服务端、在线/本地数据库（SQLite、lowdb、IndexedDB 等）、云同步、多人协作。
- 账号注册/登录、权限体系、遥测、崩溃上报、自动更新、远程配置。
- 浏览器扩展、自动填充。**已确认的例外（2026-12-25，扩展保存增量）**：扩展随安装包分发
  （见 `docs/BROWSER_EXTENSION.md`），只做只读查询与用户手动触发的填充，不自动填充、不提交表单、
  不声明静态 content script。扩展另在**用户点击扩展图标后**读取当前页面**登录表单**的用户名与密码
  字段，用于「保存到钥匣」表单预填：不发生在页面加载时、不读取登录表单以外的内容、不修改页面，
  捕获结果只存在于 popup 内存。写入密码库一律由桌面端界面执行，扩展不直接写盘。
- **已确认的例外（2026-12-28，智能填充增量）**：扩展改为通过 `chrome.scripting.registerContentScripts`
  在运行时注册 content script，页面加载即注入，**仍不做 manifest 静态声明**。脚本只监听登录表单的
  账号框与密码框（聚焦或点击）、在用户点击页面内浮层后请求凭据、把返回值写入输入框；不自动填充、不提交表单、
  不读取登录表单以外的内容、不持久化任何数据。密码只经主进程返回，主进程必须在 `GET_FILL_DATA` 中按
  `origin` 复核站点匹配，不匹配一律拒绝；浮层内不得出现密码，密码不进入扩展侧任何缓存。
- CSV 明文导入（除非用户明确确认并新增设计）。**已确认的例外（2026-12-24，阶段 6）**：仅接受
  Chrome / Edge / Firefox 导出的固定格式 CSV，按列名映射、忽略未知列，不接受任意 CSV 的字段映射；
  解析在 `src/shared/import/` 纯函数中完成，不写临时文件、不联网、不落日志；导入只允许合并，
  失败行仅在导入对话框内保留。新增其他来源（Bitwarden、1Password 等）需再次确认。
- 任何网络请求库（axios 等）或远程字体、CDN、在线图标、联网 favicon。
- 第三方密码学实现；只允许 Node 官方 `crypto`。
- 明文存储密码、PIN、卡号、持卡人、备注；明文写入日志、错误、Toast 或设置文件。

## 2. 架构分层约束

| 层 | 可以做 | 禁止 |
| --- | --- | --- |
| `src/shared/` | 纯类型、常量、纯函数、zod schema、迁移函数 | 引入 Electron、Node `fs`、网络、UI |
| `src/main/` | 密钥、加解密、文件、剪贴板、对话框、设置、日志、自动锁定 | 承载 React/UI；把密钥交给渲染进程 |
| `src/preload/` | 用 `contextBridge` 暴露窄接口与事件订阅 | 业务逻辑、持有密钥、暴露 `ipcRenderer`/`require`/`process` |
| `src/renderer/` | 页面、组件、Zustand、搜索、表单即时校验、明文展示 | 直接 `fs`、任意路径读写、网络、Node API |
| `src/test/` | 单元、集成、组件、E2E 测试 | 使用真实凭据或真实用户数据 |
| `extension/` | popup 与 content script：只读查询、手动填充、保存表单、用户点击后的登录字段捕获 | 持久化明文、发起 Native Messaging 之外的请求、自动填充、提交表单 |

- IPC 通道命名 `domain:action`，常量只放 `src/shared/ipc-channels.ts`。
- 所有 IPC 返回 `Result<T>`；主进程必须对入参做 zod 二次校验。
- 文件路径只能来自系统对话框、最近列表或当前会话；不得接受渲染进程任意构造的写入路径。
- 新增 IPC 通道时必须同步更新 5 处：通道常量、IPC 类型、preload、主进程 handler、契约测试。
- 浏览器桥接的写消息（`SAVE_CREDENTIAL`）**不得在主进程落盘**：主实例只把请求转发给已打开的
  桌面端界面，由界面合并进当前密码库并走既有保存链路。界面是密码库的唯一写入者，桥接写入不得
  绕过界面直接调用 `session.save()`，否则会与界面编辑产生 revision 竞争并静默丢弃界面改动。

## 3. 增量开发流程（强制）

一次只做一个可独立验证的增量；禁止把多个里程碑混在一个变更里。

1. **先规格**：用 OpenSpec skill（`/openspec-propose`）创建变更，写清范围、验收标准和任务清单。
   小 bug 修复可直接做，但仍需补回归测试。
2. **小步实现**：按变更任务逐条实现。每个任务只触及必要的模块。
3. **任务级验证**：每完成一个任务，至少执行
   `npm run typecheck` 与对应测试文件（`npm run test -- src/test/...`）。
4. **增量收口**：向用户汇报完成前，必须执行 `npm run verify`，全部通过。
5. **归档**：只有 `npm run verify` 通过、任务全部勾选、用户确认后，才用
   `/openspec-archive-change` 归档；归档会更新主 specs。
6. **失败处理**：验证失败先修复根因。禁止用 `--no-verify`、跳过测试、关闭 lint、
   放宽 TypeScript 严格模式来“通过”。

### 增量 verify 的含义

- 不是“最后统一测一次”，而是每个增量都必须可编译、可测试、可解释。
- 不允许提交/汇报“只写了一半、暂时不可运行”的模块。
- 汇报必须包含：改了什么、执行了哪些命令、真实结果、未验证项。
- 未实际执行的测试不得声称通过。

## 4. 测试要求

### 必须补单元测试的内容

- `src/shared/` 的纯逻辑：URL 规范化/校验、合并与冲突、搜索、迁移、schema。
- 主进程服务的关键行为：加解密往返、容器字节布局、原子保存、损坏文件、
  外部修改检测、会话锁定、剪贴板哈希清除、设置容错。
- 修复 bug 必须附带能复现该 bug 的回归测试。

### 测试基准

- 加密相关：固定 salt/DEK 的字节级测试向量 + 随机往返测试。
- 安全断言：导出的 `.vault`、备份、临时文件、日志中不得出现密码/PIN/卡号明文。
- 边界值：PIN `001234` 往返保持六位；空 URL；`javascript:` 等非法协议；
  超限图片；同名不同类型不自动合并；锁定后无数据残留。
- 组件测试（Testing Library）：密码默认明文、手动隐藏/恢复、复制反馈、
  锁定清理、空字段不可复制。
- 测试数据只能使用 `example.test` 等假数据，禁止真实凭据。

### 覆盖要求

- 新增/修改的核心模块行覆盖应达到 80% 以上；crypto、merge、migration 等高风险模块
  关键分支必须全部覆盖。
- 不允许为了覆盖率写无断言或只断言“不抛错”的测试。

## 5. 代码与安全规范

- TypeScript strict；禁止 `any`（确有必要需注释原因并限定范围）。
- 不引入新依赖除非任务必需；引入前说明用途、体积、供应链风险，并更新文档。
- 错误处理只使用设计定义的错误码与固定文案；不得把异常堆栈回传渲染进程。
- 日志只记录结构化白名单字段；键名匹配 `/password|secret|token|credential|master/i`
  的字段必须丢弃。
- 不得记录完整 URL、用户名、备注、图片内容或 payload 片段。
- 安全基线不得放宽：`contextIsolation`、`sandbox`、`nodeIntegration: false`、
  `webSecurity`、CSP `connect-src 'none'`、导航/窗口/webview/权限拦截。
- 锁定时必须清空 renderer 的 vaultStore 并丢弃明文；主进程清零 DEK/KEK。
- 密码/PIN/卡号按原始字符串处理：不 trim、不转数字、不改大小写、不丢前导零。

## 6. UI 约束

- 技术栈固定：React 18 + Ant Design 5 + Zustand + HashRouter。
- 页面中文文案；不加载远程资源；图标只用随包依赖。
- 解锁后凭据详情默认明文显示密码/PIN，不要求点击“眼睛”；列表、搜索、收藏、
  最近使用、导入预览不得展示秘密、完整卡号或备注全文（卡号最多末四位）。
- “打开网站”只调用系统默认浏览器；文案不得出现“已登录”“自动登录成功”。
- 主密码、导入/导出密码输入框默认遮挡。
- 修改 UI 后必须实际运行 `npm run dev` 验证；无法运行时要在汇报中明确说明未验证。

## 7. 完成定义（Definition of Done）

- [ ] OpenSpec 变更中的任务全部完成并勾选。
- [ ] 新增/修改逻辑有对应测试；关键分支和边界条件已覆盖。
- [ ] `npm run verify` 全部通过（typecheck + lint + 格式检查 + test + openspec validate）。
- [ ] 无敏感信息进入日志、错误、测试夹具或仓库文件。
- [ ] 新增 IPC/数据字段已同步契约、preload、主进程与测试。
- [ ] 未放宽任何安全配置。
- [ ] 汇报包含变更文件、验证命令与真实结果、剩余风险。

## 8. 常用命令

```powershell
npm install
npm run verify
npm run typecheck
npm run lint
npm run format:check
npm run test
npm run test -- src/test/unit/framework/ipc-contract.test.ts
npm run dev
npm run build
npm run dist
npm run dist:portable
```

## 9. Skills 使用策略

- 规格流程使用已安装的 OpenSpec core skills：`openspec-propose`、`openspec-explore`、
  `openspec-apply-change`、`openspec-update-change`、`openspec-sync-specs`、
  `openspec-archive-change`。
- 不自行臆造新的工作流或修改 `openspec/` 配置；需要额外 OpenSpec 工作流
  （如 `verify`）时，先征求用户同意。
- 常驻开发约束放在本文件与 `CLAUDE.md`，不要用一次性 skill 承载安全红线。
- 只有当某类重复流程（例如“安全审查”“增量验证”）需要固定步骤时，才新增项目级 skill，
  且必须先说明理由并获得用户确认。

## 10. 沟通要求

- 需求不明确时先提问，不猜业务规则；不擅自扩大已确认范围。
- 汇报简洁：改了什么、怎么验证、结果如何、还剩什么。
- 未执行或未通过的验证必须如实说明。
