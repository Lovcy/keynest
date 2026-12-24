# KeyNest 2.0 · 模块清单（阶段 0 只读审计）

- 审计日期：2026-12-24 · 基线：`main` @ `3568484`
- 说明：本清单以源码为准，逐模块给出路径、职责、关键符号与测试证据。
- 判定图例：**复用** = 满足 2.0 需求且测试充分；**修改** = 可扩展但缺边界/兼容/可测试性；**新增** = 不存在或不适合安全边界。

## 1. 主进程 `src/main/`

| 模块 | 路径 | 职责 | 关键符号 | 测试 | 2.0 判定 |
| --- | --- | --- | --- | --- | --- |
| 应用入口 | `src/main/index.ts` | 生命周期、单实例锁、服务装配、退出清理 | `app.whenReady`、`before-quit` | `ipc-bootstrap.test.ts` | 复用 |
| 窗口 | `src/main/window.ts` | 创建主窗口、加载 URL/文件 | `createMainWindow` | `window-icon.test.ts` | 复用 |
| 窗口安全基线 | `src/main/window-options.ts` | WebPreferences 安全默认值 | `WINDOW_SECURITY_DEFAULTS`、`buildWebPreferences` | `window-security.test.ts` | 复用 |
| 应用安全策略 | `src/main/security.ts` | 导航/窗口/webview/权限拦截、CSP 校验、菜单清空 | `applySecurityPolicy`、`validateCspHtml`、`configureApplicationMenu` | `csp-security.test.ts`、`security-policy.test.ts` | 复用 |
| IPC 注册 | `src/main/ipc/index.ts` | 通道注册、`Result` 包裹、事件广播、bootstrap | `handle`、`registerIpcHandlers`、`getRegisteredChannels` | `ipc-contract.test.ts`、`ipc-bootstrap.test.ts` | 复用 |
| vault handler | `src/main/ipc/handlers.ts` | 生命周期 handler + zod 校验 + 路径授权 | `createVaultHandlers`、`parseInput` | `handlers.test.ts`、`handlers-recent.test.ts` | 复用 |
| 设置 handler | `src/main/ipc/settings-handlers.ts` | 设置读取/更新/移除最近 | `createSettingsHandlers` | `settings-handlers.test.ts` | 复用 |
| 转移 handler | `src/main/ipc/transfer-handlers.ts` | 导出/解密导入/安全备份/改密 | `createTransferHandlers` | `transfer-handlers.test.ts` | 复用 |
| 动作 handler | `src/main/ipc/actions.ts` | 复制/清空剪贴板/打开网址 | `createActionHandlers` | `action-handlers.test.ts` | 复用 |
| 加密核心 | `src/main/services/crypto.ts` | 容器格式、KDF、AEAD、AAD、加解密 | `createVaultContainer`、`unlockVaultContainer`、`sealPayload`、`parseContainer`、`deriveKek` | `crypto.test.ts` | **复用（冻结）** |
| 文件层 | `src/main/services/vault-file.ts` | 读写、原子写入、快照、rekey | `createVaultFile`、`unlockVaultFile`、`saveVaultFile`、`rekeyVaultFile`、`writeFileAtomic` | `vault-file.test.ts` | 复用 |
| 会话 | `src/main/services/session.ts` | 状态机、自动锁定、保存串行链、改密 | `SessionService` | `session.test.ts`、`session-backup.test.ts`、`session-change-password.test.ts` | 复用 |
| 转移业务 | `src/main/services/transfer.ts` | 导出/解密导入 | `exportVaultFile`、`decryptImportFile` | `transfer.test.ts` | 复用 |
| 备份 | `src/main/services/backups.ts` | `pre-import`/`pre-rekey`/`.bak` 备份与裁剪 | `createSafetyBackup`、`refreshFallbackBackup` | `backups.test.ts` | **修改** |
| 路径 | `src/main/services/paths.ts` | 路径授权、扩展名、默认目录 | `grantVaultPath`、`isVaultPathGranted`、`suggestVaultPath` | `paths.test.ts` | 复用 |
| 电源监听 | `src/main/services/power-monitor.ts` | 休眠/锁屏锁定 | `registerPowerLock` | — | 复用 |
| payload 完整性 | `src/main/services/payload-integrity.ts` | 一致性 + 图片内容校验 | `assertPayloadIntegrity`、`verifyPayloadImages` | `payload-integrity.test.ts` | 复用 |
| 设置服务 | `src/main/services/settings.ts` | `settings.json` 读写/容错/原子保存 | `SettingsService`、`resolveSettingsPath` | `settings-service.test.ts` | 复用 |
| 剪贴板 | `src/main/services/clipboard.ts` | 哈希清除 | `ClipboardService` | `clipboard-service.test.ts` | 复用 |
| 日志 | `src/main/services/logger.ts` | 结构化脱敏日志 + 轮转 | `LoggerService`、`sanitizeLogEvent`、`resolveLogPath` | `logger-*.test.ts` | 复用 |
| 错误 | `src/main/services/errors.ts` | 错误码载体 | `VaultError` | `error-codes.test.ts` | 复用 |

## 2. 预加载 `src/preload/`

| 模块 | 路径 | 职责 | 关键符号 | 测试 | 2.0 判定 |
| --- | --- | --- | --- | --- | --- |
| 桥接 | `src/preload/index.ts` | `contextBridge` 暴露 `window.workbench` | `workbenchApi`、`subscribe` | `preload.test.ts` | 复用 |
| 类型 | `src/preload/index.d.ts` | Window 类型声明 | — | — | 复用 |

## 3. 渲染层 `src/renderer/src/`

| 模块 | 路径 | 职责 | 2.0 判定 |
| --- | --- | --- | --- |
| 入口/路由 | `main.tsx`、`App.tsx` | HashRouter 路由表、ConfigProvider | 复用 |
| 欢迎页 | `routes/WelcomePage.tsx` | 创建/打开入口、最近密码库 | 复用 |
| 创建页 | `routes/CreateVaultPage.tsx` | 名称/主密码/确认/自动锁定 | 复用 |
| 打开页 | `routes/OpenVaultPage.tsx` | 选文件 + 解锁 | 复用 |
| 锁定页 | `routes/LockedScreen.tsx` | 解锁/关闭 | 复用 |
| 工作台 | `routes/HomePage.tsx` | 搜索/筛选/收藏/最近/虚拟化网格 | 复用 |
| 详情页 | `routes/CredentialDetailPage.tsx` | 明文展示、复制、编辑、删除 | 复用 |
| 设置页 | `routes/SettingsPage.tsx` | 改密、安全设置、备份状态、应用设置 | 复用 |
| 重定向 | `routes/EntryRedirect.tsx` | 按会话状态跳转 | 复用 |
| 会话桥 | `components/SessionBridge.tsx` | 引导、锁定事件、活动心跳 | 复用 |
| 剪贴板提示 | `components/ClipboardNotifier.tsx` | 清除结果提示 | 复用 |
| 凭据卡片 | `components/credentials/CredentialCard.tsx` | 摘要、收藏、更多操作 | 复用 |
| 凭据表单 | `components/credentials/CredentialFormDrawer.tsx` | 新建/编辑、类型切换确认 | 复用 |
| 图片选择 | `components/credentials/CredentialImagePicker.tsx` | 图片上传/替换/删除 | 复用 |
| 头像 | `components/credentials/CredentialAvatar.tsx` | 图片或首字头像 | 复用 |
| 分类标签管理 | `components/credentials/CategoryTagManagerModal.tsx` | 分类/标签 CRUD | 复用 |
| 删除确认 | `components/credentials/DeleteCredentialModal.tsx` | 删除二次确认 | 复用 |
| 导入导出弹窗 | `components/transfer/TransferDialog.tsx` | Tabs 容器 | 复用 |
| 导出面板 | `components/transfer/ExportPanel.tsx` | 导出密码模式与执行 | 复用 |
| 导入面板 | `components/transfer/ImportPanel.tsx` | 解密预览、冲突处理、应用 | 复用 |
| 布局外壳 | `components/layout/VaultShell.tsx` | 侧栏、弹窗集中渲染 | 复用 |
| 图标按钮 | `components/ui/IconButton.tsx` | 统一图标按钮 | 复用 |
| 占位 | `components/PagePlaceholder.tsx` | 404 | 复用 |
| 会话 store | `stores/session-store.ts` | 会话快照 | 复用 |
| 密码库 store | `stores/vault-store.ts` | 明文 payload、防抖保存、CRUD | 复用 |
| UI store | `stores/ui-store.ts` | 搜索/筛选/视图/弹窗 | 复用 |
| 设置 store | `stores/settings-store.ts` | 应用设置副本 | 复用 |
| 图片服务 | `services/image-assets.ts` | 读取、校验、SHA-256、base64 | 复用 |
| 格式化 | `lib/format.ts` | 相对时间 | 复用 |
| 网格 | `lib/grid.ts` | 列数计算 | 复用 |
| 动作反馈 | `lib/action-feedback.ts` | 复制/收藏/打开提示文案 | 复用 |
| 动作 hook | `hooks/use-credential-actions.ts` | 复制/打开/快捷登录 | 复用 |
| 主题 token | `theme/tokens.ts` | Warm Minimalism 设计 token | 复用 |

## 4. 共享层 `src/shared/`

| 模块 | 路径 | 职责 | 测试 | 2.0 判定 |
| --- | --- | --- | --- | --- |
| 类型 | `types/{common,ipc,settings,vault}.ts` | 领域类型、IPC 契约、设置 | `schemas.test.ts` | 复用 |
| 错误码 | `error-codes.ts` | 错误码与固定文案 | `error-codes.test.ts` | 复用 |
| 通道常量 | `ipc-channels.ts` | 24 通道 + 4 事件 | `ipc-contract.test.ts` | 复用 |
| 常量 | `constants.ts` | 非敏感默认值 | — | 复用 |
| 稳定序列化 | `canonical-json.ts` | AAD/payload 字节 | `canonical-json.test.ts` | 复用 |
| 凭据规则 | `credentials.ts` | 类型/字段白名单/摘要/排序 | `credential-rules.test.ts`、`credential-sort.test.ts` | 复用 |
| 搜索 | `search.ts` | 索引/匹配/筛选/排序 | `search.test.ts` | 复用 |
| 合并 | `merge.ts` | 冲突判定/覆盖/合并 | `merge.test.ts` | 复用 |
| 网址 | `url.ts` | 规范化/摘要/冲突键 | `url.test.ts` | 复用 |
| 图片 | `images.ts` | 识别/体积/SVG 黑名单 | `images.test.ts` | 复用 |
| payload 完整性 | `payload-integrity.ts` | 引用/唯一性/默认项/图片 | `payload-integrity.test.ts` | 复用 |
| 分类标签 | `taxonomy.ts` | 规范化/判重 | `taxonomy.test.ts` | 复用 |
| 备份提醒 | `backup-reminder.ts` | 状态与提醒规则 | `backup-reminder.test.ts` | 复用 |
| 凭据动作 | `credential-actions.ts` | 复制字段/打开/快捷登录 | `credential-actions.test.ts` | 复用 |
| schema | `schemas/{vault,settings,transfer,actions}.ts` | zod 校验 | `schemas.test.ts`、`settings-schemas.test.ts`、`transfer-schemas.test.ts`、`action-schemas.test.ts` | 复用 |
| **迁移** | `migrations/index.ts` | 版本迁移 | **无（空壳 `export {}`）** | **修改/新增** |

## 5. 测试 `src/test/`

| 目录 | 内容 | 2.0 判定 |
| --- | --- | --- |
| `unit/framework/` | CSP/菜单/导航/权限/preload/IPC 契约/错误码/窗口图标 | 复用 |
| `unit/main/` | 加密/文件/会话/handler/preload/日志/备份/转移 | 复用 |
| `unit/renderer/` | 页面/组件/store/格式化/网格/主题 | 复用 |
| `unit/shared/` | 序列化/schema/合并/搜索/网址/图片/分类/备份提醒 | 复用 |
| `integration/` | 生命周期/凭据管理/旧格式兼容 | 复用 |
| `e2e/` | Playwright + Electron 冒烟与性能基准 | 复用 |

## 6. 2.0 新增模块（仓库中不存在）

| 模块 | 说明 | 依据 |
| --- | --- | --- |
| PasswordGeneratorService | 密码生成器（CSPRNG） | 仓库无生成器 |
| PasswordHistoryService | 密码历史（加密 payload 内） | payload 无历史字段 |
| TrashService | 回收站（软删除/恢复/永久删除） | 现为硬删除 |
| SecurityAuditService | 弱/重复/长期未更新/缺网址检测 | 无检测逻辑 |
| BrowserIntegrationService + NativeHost | 扩展桥接、协议、来源白名单 | 无扩展/bridge 代码 |
| LicenseService | Free/Pro、Ed25519 验签、激活 | 无 license 代码 |
| UpdateService | 自动更新元数据与完整性 | 无更新机制 |
| MigrationRunner | schemaVersion 迁移与回滚 | `migrations/index.ts` 空壳 |
| FileLock | 跨进程写入锁 | 仅单实例锁 |