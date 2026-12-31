# KeyNest 开发进度

- **最后更新**：2026-12-28
- **当前版本**：v0.0.1（见 `package.json`）
- **分支**：`main`

---

## 1. 已完成能力（v0.0.1 确认）

| 能力 | 实现位置 | 状态 |
| --- | --- | --- |
| 本地加密密码库（`PWVB` 容器） | `src/main/services/crypto.ts`、`vault-file.ts` | ✅ |
| 主密码 / KEK / DEK（scrypt + AES-256-GCM） | `src/main/services/crypto.ts` | ✅ |
| 密码生成器 | `src/shared/password-generator.ts` | ✅ |
| 密码历史（每项最多 10 条） | `src/shared/password-history.ts` | ✅ |
| 安全中心 | `src/shared/security-audit.ts` | ✅ |
| 回收站（上限 5000） | payload `trash` | ✅ |
| 加密导入 / 导出 | `src/main/services/transfer.ts` | ✅ |
| CSV 导入（Chrome/Edge/Firefox 固定格式） | `src/shared/import/` | ✅ |
| 备份中心 + 自动备份 | `src/main/services/backups.ts`、`auto-backup.ts` | ✅ |
| 浏览器扩展（Chrome / Edge，MV3） | `extension/` | ✅ |
| Native Messaging + 命名管道 | `src/main/native-host/`、`bridge-server.ts` | ✅ |
| 自动锁定 + 剪贴板清理 | `src/main/services/session.ts`、`clipboard.ts` | ✅ |
| 跨进程写入锁 | `src/main/services/file-lock.ts` | ✅ |
| payload 迁移框架（2→3→4→5） | `src/shared/migrations/` | ✅ |
| 设置容错与原子写入 | `src/main/services/settings.ts` | ✅ |
| 深色模式（浅/深/跟随系统，原生界面跟随） | `src/renderer/src/theme/`、`src/main/theme.ts` | ✅ |

---

## 2. 四项核心功能进度

| 阶段 | 功能 | 需求分析 | 技术设计 | OpenSpec | 实现 | 测试 | 验收 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 多密码库管理 | ✅ | ✅ | ✅ | ✅ | ✅ 单元/集成/E2E 通过 | ⬜ |
| 2 | 多密码管理器导入 | ✅ | ✅ | ✅ | ✅ | ✅ 单元/集成/E2E 全通过 | ⬜ |
| 3 | 系统托盘 | ✅ | ✅ | ⬜ | ✅ | ✅ 单元/E2E 通过 | ⬜ |
| 4 | 浏览器智能填充 | ✅ | ✅ | ⬜ | ✅ | ✅ 单元/扩展 E2E 通过 | ⬜ |

图例：✅ 完成 / ⚠️ 部分完成 / ⬜ 未开始

---

## 3. 第一阶段 · 多密码库管理

### 3.1 已完成

- [x] 项目现状只读审计（Git、依赖、目录、调用链）
- [x] 单库架构与多库需求差距分析（12 项）
- [x] 四项关键决策经用户确认
  - 会话模型：单活动会话 + 切换器
  - 显示名：本地别名 + payload 名称
  - 未保存修改：先自动保存，失败则中止切换
  - 文档规划：批准完整规划
- [x] 文档产出：`docs/features/multi-vault/`（6 份）
- [x] 路线图：`docs/roadmap/`（2 份）
- [x] OpenSpec 变更 `add-multi-vault-management`（4 份产物，`validate --strict` 通过）
- [x] 共享层：`VaultLibraryEntry`、清单 schema、`VAULT_LIBRARY_LIMIT = 50`
- [x] 主进程：`SettingsService` 清单 CRUD、容错恢复、`isKnownVaultPath`
- [x] IPC：5 个新通道（`vault:library-*` 与 `vault:reveal-path`），同步 5 处
- [x] 修复 R1：导出目标不得命中任何已知库路径
- [x] 修复 R2：关闭密码库前先落盘未保存修改
- [x] 修复 R3：切换时清理保存定时器与保存链
- [x] 渲染进程：库管理页 `/vaults`、切换流程、各处入口
- [x] 单元 / 集成测试：1112 passed
- [x] `npm run verify` 全绿（typecheck + lint + format:check + test + openspec:validate）
- [x] E2E：11 passed（含 2 个多库用例）
- [x] 修复首轮 UI 复核发现的三项问题（U1 锁定页跳转被拦截、U2 库清单行布局、U3 欢迎页按钮尺寸）

### 3.2 待完成

- [ ] 用户确认验收后归档 OpenSpec change

---

## 4. 第二阶段 · 多密码管理器数据导入

### 4.1 已完成

- [x] 现状只读审计（`csv.ts` / `external-import.ts` / `transfer.ts` / `ImportPanel.tsx`）
- [x] 七项范围决策经用户确认
  - 支持范围：全部走 CSV（Bitwarden / 1Password / LastPass / KeePass / Chrome / Edge / Firefox）
  - 原生格式：不支持 `.kdbx` / `.1pux` / Bitwarden JSON
  - 文件夹与分组：映射为标签
  - Bitwarden `type` 列：一律按 `website`
  - 专有字段：收藏导入，TOTP 与自定义字段忽略
  - 选择性导入与差异对比：不属于本阶段
  - 来源识别：按表头自动识别，失败时手选
- [x] 文档产出：`docs/features/multi-manager-import/`（6 份）
- [x] OpenSpec 变更 `add-multi-manager-import`（4 份产物，`validate --strict` 通过）
- [x] 共享层：`source-rules.ts` 规则表 + `identifyImportSource` + 标签/收藏生成
- [x] IPC：`vault:parse-external-import` 入参增加可选 `source`，出参增加 `source`、`sourceOverridden`（未新增通道）
- [x] 主进程：非 `.csv` 扩展名直接拒绝并提示先导出为 CSV
- [x] 渲染进程：来源选择器、识别结果展示、常驻数据丢失披露
- [x] 单元 / 集成测试：1205 passed（126 files）
- [x] `npm run verify` 全绿（typecheck + lint + format:check + test + openspec:validate）
- [x] E2E：15 passed（含 4 个多来源导入用例与 1 个模板往返用例）
- [x] 真实 Electron 截图复核：来源选择器、识别来源与披露说明、导入完成统计
- [x] 用户追加三项需求并实现（2026-12-28）
  - 打开导入页默认选中 CSV（`ImportPanel.tsx` 的 `source` 初值改为 `external`）
  - 新增 `vault:export-import-template` 通道与「导出 CSV 模板」入口，模板列固定
    `名称/网址/用户名/密码/备注/标签/图标`，仅表头 + UTF-8 BOM
  - 导入成功后「应用导入」按钮禁用并显示「本次导入已完成」，关闭对话框后恢复
  - 图标列解析为 CSV 同目录图片文件名，拒绝含目录部分的取值；缺失或格式不支持则跳过并列出
  - 外部导入上限由 16 MiB 提升至 64 MiB
- [x] 用户报告导出流程缺陷并修正（2026-12-28）
  - 原实现要求先点「选择保存位置」再点「开始导出」，否则报「请先选择保存位置」
  - 改为点「开始导出」先校验密码、再打开系统保存对话框；取消则不写文件也不报错
  - 移除「选择保存位置」按钮；主进程记住上次导出目录作为下次保存对话框默认位置
  - 导出成功后清空密码，下一次导出重新校验并重新弹框
- [x] 模板入口位置调整（2026-12-28 用户提出）
  - 「CSV 导入模板」区块从「导出」页移到「导入」页最顶部（明文警示之上），不随来源切换隐藏
  - 导出成功后给出顶部轻提示，并在入口旁保留可复制的保存路径
  - 导出失败由页面底部错误条改为顶部轻提示（模板入口已上移）
- [x] 用户实测反馈并修复 CSV 编码问题（2026-12-28）
  - 根因：Excel 中文 Windows 另存 CSV 落成 GB18030 并丢掉 BOM，表头被按 UTF-8 解成乱码
  - 新增 `src/main/services/csv-encoding.ts`，自动识别 UTF-8 / UTF-16LE / UTF-16BE / GB18030
  - Excel「图片放入单元格」的 `=DISPIMG(...)` 公式单列错误码 `E_IMPORT_ICON_EMBEDDED`
  - 未新增依赖，只用 Node 内置 `buffer.isUtf8()` 与 `TextDecoder`
- [x] 导入导出对话框分块样式（2026-12-28 用户提出）
  - 页签内容加 `.transfer-pane` 底板：白底 + 描边 + 圆角 + 轻阴影，页签切换时整块替换
  - 导入页改为两个并列分块：一个只包「CSV 导入模板」导出入口，一个包导入流程本体
  - 缩进页签导航与内容间距，边界一眼可见

### 4.2 待完成

- [ ] **真实导出样本核对**：Bitwarden / 1Password / LastPass / KeePass 的列名尚未与真实样本核对
- [ ] 用户确认验收后归档 OpenSpec change

### 4.3 已知限制

| 编号 | 限制 | 说明 |
| --- | --- | --- |
| L1 | 列名未经真实样本核对 | 规则表数据驱动，样本到位后只改 `source-rules.ts` 常量 |
| L2 | 多账号项不归并 | 一个站点多个账号会变成多条凭据 |
| L3 | TOTP / 自定义字段 / card 专用字段丢弃 | 已在界面常驻披露 |
| L4 | 原生 `.kdbx` / `.1pux` 不支持 | 已在错误文案与界面说明中提示 |

---

## 4. 已知既有缺陷（本增量一并修复）

| 编号 | 缺陷 | 位置 | 状态 |
| --- | --- | --- | --- |
| G7 / R2 | 关闭密码库前不落盘未保存修改（500ms 防抖窗口内丢失） | `src/renderer/src/components/layout/VaultShell.tsx` | ✅ 已修复 |
| R1 | 导出目标只校验「≠ 当前库路径」，可能覆盖其他库 | `src/main/services/transfer.ts` | ✅ 已修复 |
| R3 | 切换后渲染进程残留保存定时器，弹出误导性错误 | `src/renderer/src/stores/vault-store.ts` | ✅ 已修复 |

---

## 5. 第三阶段 · 系统托盘（已实现，待人工实测与验收）

### 5.1 已确认决策（2026-12-28）

- [x] 关闭窗口（×）的行为**由设置项控制**：新增 `closeToTray`，默认 `true`（隐藏到托盘）
- [x] 托盘右键菜单：打开主窗口 / 锁定密码库（仅解锁时出现）/ 退出
- [x] 开机启动**本期不做**（涉及写注册表 Run 键，单独一批）
- [x] 托盘提示只显示「钥匣 KeyNest + 状态」，不显示密码库名称
- [x] 左键单击托盘图标＝恢复并聚焦窗口

### 5.2 文档产出

| 文档 | 内容 |
| --- | --- |
| `docs/features/system-tray/REQUIREMENTS.md` | 8 条功能需求、4 条非功能需求、10 条验收标准、4 项风险 |
| `docs/features/system-tray/TECHNICAL_DESIGN.md` | `TrayService` 设计、窗口单例、关闭拦截、状态刷新机制 |
| `docs/features/system-tray/DATA_MODEL.md` | `closeToTray` 字段、settings.json 容错与降级兼容 |
| `docs/features/system-tray/SECURITY_REVIEW.md` | 6 项风险评级，「隐藏 ≠ 锁定」的缓解措施 |
| `docs/features/system-tray/TEST_PLAN.md` | 单元/集成/E2E 用例 + 6 项人工实测项 |

### 5.3 关键现状风险

- `src/main/index.ts:190` 的 `window-all-closed` 目前直接 `app.quit()`；启用托盘后窗口是隐藏而非销毁，该事件不再触发。当前仓库中只有退出路径依赖它。
- `src/main/index.ts:65` 的 `second-instance` 只处理 `isMinimized()`，不处理已隐藏窗口，必须随本阶段一并修复。
- `SessionService` 没有通用状态变化事件，托盘刷新改在 IPC 后置 + 订阅 `locked` 事件，不修改核心安全模块。
- `src/main/index.ts:159` 未保存窗口引用，`activate` 会创建第二个窗口；本阶段引入窗口单例。

### 5.4 实现记录（2026-12-28）

新增与改动：

| 文件 | 改动 |
| --- | --- |
| `src/main/tray.ts` | 新增。`buildTrayMenu` / `resolveTrayTooltip` 纯函数、`resolveCloseAction` 关闭决策、`TrayService` 生命周期 |
| `src/main/index.ts` | 窗口单例 `ensureMainWindow` / `showMainWindow`、关闭拦截、托盘装配、`tray.started` / `tray.failed` 日志、`second-instance` 与 `activate` 改走恢复逻辑、退出清理链加入 `tray.dispose()` |
| `src/main/ipc/index.ts` | `registerIpcHandlers` 增加可选 `onSessionChange`；`vault:create/open/unlock/lock/close` 成功后通知托盘刷新（`notifyAfter`） |
| `src/main/services/session.ts` | 未改动；通过既有 `SESSION_EVENTS.locked` 订阅覆盖自动锁定、休眠、锁屏 |
| `src/shared/types/settings.ts`、`src/shared/constants.ts`、`src/shared/schemas/settings.ts` | 新增 `closeToTray`（默认 `true`），未提升 `SETTINGS_VERSION` |
| `src/main/services/settings.ts` | `SETTINGS_FIELDS` 加入 `closeToTray` |
| `src/renderer/src/routes/SettingsPage.tsx` | 「应用设置」新增「关闭窗口时最小化到托盘」开关与两段说明文案 |

测试：

| 文件 | 内容 |
| --- | --- |
| `src/test/unit/main/tray-menu.test.ts` | 菜单状态矩阵、提示文案、关闭决策共 16 例 |
| `src/test/unit/main/tray-service.test.ts` | 生命周期、刷新、点击分发、幂等销毁、构造失败共 8 例 |
| `src/test/unit/main/settings-service.test.ts` | `closeToTray` 缺字段/类型错误/null/持久化/未知字段共 6 例 |
| `src/test/e2e/tray-window.spec.ts` | 默认隐藏到托盘、关闭开关后退出、设置持久化、隐藏不丢未保存修改共 4 例 |

验证结果（真实执行）：

- `npm run verify`：typecheck + lint + format:check + **1249 passed（129 files）** + OpenSpec 31/31，全部通过。
- `npm run test:e2e`：**19 passed**（原有 15 + 新增 4）。
- 托盘创建成功通过主进程日志 `tray.started` 断言确认，不是静默降级。

### 5.5 未验证项（NOT RUN，不得视为通过）

| 编号 | 项目 | 状态 |
| --- | --- | --- |
| E-001 | 系统托盘图标实际可见、右键菜单实际弹出 | NOT RUN（自动化无法观察系统托盘区域） |
| E-002 | 窗口隐藏后超过自动锁定时长仍自动锁定 | NOT RUN（最短 5 分钟，未安排人工实测） |
| E-003 | 窗口隐藏时休眠系统后唤醒已锁定 | NOT RUN |
| E-004 | 窗口隐藏时锁屏后已锁定 | NOT RUN |
| E-005 | 窗口隐藏时双击程序图标唤回窗口 | NOT RUN（E2E 未覆盖 `second-instance`） |
| E-006 | 解锁态点击托盘「退出」清除剪贴板 | NOT RUN |

上述六项需要用户在真实桌面环境执行。代码层面已确认自动锁定定时器在主进程（`session.ts` 的 `setInterval`），不依赖窗口可见性，但**这是代码审阅结论，不是实测结论**。

### 5.6 待完成

- [x] 创建实现与测试
- [ ] 创建 OpenSpec change `add-system-tray`（本次实现先于规格产物，需补）
- [ ] 人工实测 §5.5 六项
- [ ] 用户确认验收后归档 OpenSpec change

---

## 6. 第四阶段 · 浏览器智能填充（需求分析完成）

### 6.1 已确认决策（2026-12-28）

- [x] content script 注入方式：**动态注册**（`chrome.scripting.registerContentScripts`），页面加载即注入
- [x] 触发时机：用户**聚焦密码框**时
- [x] 候选选择：**页面内浮层**（Shadow DOM 隔离）
- [x] 密码更新检测：**本阶段不做**

> 第一项放宽了原有「不声明静态 content script」边界，`AGENTS.md` §1 已同步改写为 2026-12-28 例外。

### 6.2 文档产出

| 文档 | 内容 |
| --- | --- |
| `docs/features/smart-autofill/REQUIREMENTS.md` | 8 条功能需求、5 条非功能需求、11 条验收标准、5 项风险 |
| `docs/features/smart-autofill/TECHNICAL_DESIGN.md` | background 中转、动态注册幂等、浮层状态机、协议升级与 origin 校验 |
| `docs/features/smart-autofill/DATA_MODEL.md` | 协议版本 1→2、`BridgeMatch.items`、`GET_FILL_DATA.origin` 必填、扩展内部消息 |
| `docs/features/smart-autofill/SECURITY_REVIEW.md` | 8 项风险，「origin 是自报字段」的防护边界说明 |
| `docs/features/smart-autofill/TEST_PLAN.md` | 主进程/扩展单元用例 + 9 项扩展 E2E + 8 项人工实测 |

### 6.3 关键现状与必修缺口

- `content script` **无法**直接 `connectNative`，必须新增 background service worker 中转（`chrome.runtime.connectNative` 只在扩展页面与 worker 可用）。
- **`GET_FILL_DATA` 不校验站点**：`browser-bridge.ts:118-140` 只按 `credentialId` 取凭据。本阶段把 `origin` 设为必填并用 `isSiteMatch` 复核，不匹配返回 `E_INVALID_MESSAGE`。
- `BridgeMatch` 不含账号项列表，多账号无法在浮层中逐条展示；本阶段增加 `items` 摘要（上限 10）。
- `BRIDGE_PROTOCOL_VERSION` 从 1 升到 2，旧扩展会被主进程的版本检查拒绝。
- 现有构建只产出 `popup` 与 `content` 两个入口，新增 background 需要第三个 rollup input。

### 6.4 实现记录（2026-12-28）

新增：

| 文件 | 内容 |
| --- | --- |
| `extension/background.ts` | MV3 service worker：注册 content script + 中转桥接请求 |
| `extension/lib/register-content-script.ts` | 运行时注册，幂等，`allFrames: false` |
| `extension/lib/bridge-router.ts` | 扩展内部消息解析与转发 |
| `extension/lib/inline-prompt.ts` | 浮层渲染与状态机（open shadow DOM） |
| `vite.extension-background.config.ts` | 第三个构建入口，输出 ESM `background.js` |

改动：

| 文件 | 改动 |
| --- | --- |
| `extension/public/manifest.json` | 新增 `background`（`type: module`），权限未变 |
| `extension/content.ts` | 挂载聚焦触发逻辑 |
| `extension/lib/content-script.ts` | 新增 `attachInlineFillTrigger`，幂等挂载 |
| `extension/lib/popup-controller.ts` | `GET_FILL_DATA` 补 `origin` |
| `src/shared/constants.ts` | 协议版本 1→2，新增 `BRIDGE_MATCH_ITEMS_LIMIT = 10` |
| `src/shared/types/bridge.ts` | `BridgeMatchItem`、`BridgeMatch.items`、`GetFillDataPayload.origin` |
| `src/shared/schemas/bridge.ts` | `getFillDataPayloadSchema` 新增必填 `origin` |
| `src/main/services/browser-bridge.ts` | `GET_FILL_DATA` 增加 `isSiteMatch` 站点复核；`toBridgeMatch` 输出账号项摘要 |
| `AGENTS.md` | §1 新增 2026-12-28 智能填充例外，改写动态注册边界 |

测试：

| 文件 | 内容 |
| --- | --- |
| `src/test/unit/main/browser-bridge.test.ts` | origin 不匹配、仿冒域名、缺 origin、items 摘要（+3 例） |
| `src/test/unit/extension/register-content-script.test.ts` | 注册幂等与参数（4 例） |
| `src/test/unit/extension/bridge-router.test.ts` | 消息解析与转发（6 例） |
| `src/test/unit/extension/inline-prompt.test.ts` | 浮层状态机与渲染（13 例） |
| `src/test/unit/extension/inline-fill-trigger.test.ts` | 聚焦触发与填充（9 例） |
| `src/test/e2e-extension/smart-autofill.spec.ts` | 真实 Chrome：聚焦出现入口、点选填充、不提交表单、无匹配无入口（2 例） |

验证结果（真实执行）：

- `npm run verify`：typecheck + lint + format:check + **1287 passed（130 files）** + OpenSpec 31/31，全部通过。
- `npm run test:e2e`：**19 passed**。
- `npm run test:e2e:extension`：**4 passed**（既有 2 + 新增 2）。

实现过程中修掉的两个真实缺陷：

1. `attachBackground` 原来把 `globalThis.scripting` 当作 chrome API 传入，实际应为 `chrome.scripting`；注册因此静默失败，扩展 E2E 首轮无法看到浮层。
2. `registerContentScripts` 不接受 `matchAboutBlank` 字段，传入会导致整次注册被拒；已移除该字段。

### 6.5 未验证项（NOT RUN）

| 编号 | 项目 | 状态 |
| --- | --- | --- |
| E-001 | 真实登录页上入口的视觉位置与遮挡情况 | NOT RUN（E2E 用本地测试页，未在真实站点目视确认） |
| E-003 | 站点 CSS 很重时浮层是否仍可读 | NOT RUN |
| E-006 | 用户按回车提交时的行为 | NOT RUN（仅验证填充本身不触发提交） |
| E-007 | iframe 内登录框 | NOT RUN |
| E-008 | 页面脚本能否读到浮层内部 | NOT RUN（已改为 open shadow DOM，预期可读但只含凭据名与用户名） |

### 6.6 待完成

- [ ] 创建 OpenSpec change `add-smart-autofill`（本次实现先于规格产物，需补）
- [ ] 人工实测 `TEST_PLAN.md` §6 剩余项
- [ ] 用户确认验收后归档 OpenSpec change

---

## 7. 第五阶段 · 深色模式（已实现，待人工验收）

### 7.1 已确认决策（2026-12-28）

- 覆盖范围：桌面端全部界面 + 原生窗口界面（窗口背景、原生菜单、系统对话框）；浏览器扩展 popup 不在本轮。
- 配色方向：暖调品牌深色（暖炭底 + 提亮香槟金），延续 Warm Minimalism。
- 跟随系统：实时响应操作系统主题变化，无需重启。
- 对比度：正文、次要文字、品牌色与语义色 ≥ 4.5:1（WCAG AA），由单元测试固化。

### 7.2 实现记录

| 层 | 内容 |
| --- | --- |
| 共享层 | `ThemeMode` 增加 `dark`；新增 `src/shared/theme.ts` 统一解析规则；`THEME_BACKGROUND_COLORS` 供主进程窗口背景使用 |
| 主进程 | 新增 `src/main/theme.ts`（`nativeTheme` 应用、窗口背景、启动主题准备）；`settings:update` 主题变化回调；`system` 时监听 `nativeTheme` 的 `updated` 事件；窗口创建接收背景色 |
| 渲染层 | `uiTokensDark` / `workbenchThemeDark`、`global.css` 深色变量块、`resolveTheme`、`App.tsx` 写入 `data-resolved-theme`、设置页三选项 |
| 测试 | schema 与容错、主题解析、token 镜像、对比度、设置页、主进程 theme/window、IPC 回调；E2E 3 条（深色启动、即时切换、重启保持） |

### 7.3 待完成

- [ ] 人工验收：系统深浅切换、显式深浅切换、重启保持、切换不锁定会话、无首帧白闪
- [ ] 用户确认验收后归档 OpenSpec change `add-dark-mode`

---

## 8. 验证基线

| 命令 | 用途 | 是否 verify 门禁 |
| --- | --- | --- |
| `npm run typecheck` | TypeScript 严格模式 | ✅ |
| `npm run lint` | ESLint | ✅ |
| `npm run format:check` | Prettier | ✅ |
| `npm run test` | 单元 + 集成（vitest） | ✅ |
| `npm run openspec:validate` | OpenSpec 校验 | ✅ |
| `npm run verify` | 上述 5 项汇总 | — |
| `npm run test:e2e` | Playwright E2E | ❌ 单独执行 |
| `npm run test:e2e:extension` | 扩展 E2E | ❌ 单独执行 |
| `npm run benchmark` | 性能基准 | ❌ 单独执行 |
| `npm run dev` | 实际 UI 验证 | ❌ 单独执行 |

> `scripts/verify.mjs` 只跑前 5 项；E2E、benchmark 与 `npm run dev` 必须单独执行并如实记录。
