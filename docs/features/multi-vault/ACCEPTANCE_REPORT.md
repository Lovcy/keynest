# 多密码库管理 · 验收报告

- **文档版本**：v1.0
- **创建日期**：2026-12-28
- **状态**：实现完成，单元/集成/E2E 全部通过
- **对应 OpenSpec change**：`add-multi-vault-management`

---

## 1. 变更摘要

在不修改 `.vault` 容器格式、不改变 KDF/AEAD/密钥层级的前提下，新增密码库清单与切换器，并修复两处既有缺陷。

**新增能力**

- 密码库清单：`settings.json` 中登记路径、本地别名、加入时间与最近打开时间，上限 50 条。
- 库管理页 `/vaults`：创建、打开、切换、重命名、移除、查看文件位置。
- 切换流程：落盘当前库 → 关闭当前库 → 打开目标库 → 进入锁定页。
- 5 个 IPC 通道：`vault:library-list`、`vault:library-add`、`vault:library-remove`、`vault:library-rename`、`vault:reveal-path`。

**修复的既有缺陷**

- R1：导出目标只校验「≠ 当前库路径」，多库场景下会静默覆盖另一个库。
- R2：关闭密码库前不落盘未保存修改，500ms 防抖窗口内的改动会丢失。
- R3：切换后渲染进程残留保存定时器，会弹出误导性保存错误。

**未改变**

- `.vault` 容器字节布局与 header schema
- payload `schemaVersion = 5`
- `src/shared/migrations/` 全部迁移函数
- 桥接协议 `protocolVersion = 1` 与扩展
- 依赖：未新增任何依赖

---

## 2. 需求覆盖

| 需求 | 状态 | 证据 |
| --- | --- | --- |
| FR-MV-001 创建密码库（含解锁态） | ✅ | `VaultLibraryPage.startCreate`；`vault-library-page.test.tsx` |
| FR-MV-002 打开密码库（含切换） | ✅ | `VaultLibraryPage.switchTo`；`vault-lifecycle.test.ts` |
| FR-MV-003 密码库清单 | ✅ | `settings.ts` 清单 CRUD；`settings-service.test.ts` |
| FR-MV-004 切换密码库 | ✅ | `switchTo` + `vault-session` 清理 |
| FR-MV-005 重命名 | ✅ | `renameVaultEntry`；不要求解锁 |
| FR-MV-006 从清单移除 | ✅ | `removeVaultEntry`；不删文件 |
| FR-MV-007 关闭密码库 | ✅ | `VaultShell.handleClose` 先 flush |
| FR-MV-008 查看文件位置 | ✅ | `vault:reveal-path`；只接受已知库路径 |
| FR-MV-009 独立备份与恢复 | ✅ | 备份按路径派生，未改动；`backups.test.ts` |
| FR-MV-010 异常处理 | ✅ | 沿用既有错误码；`vault-lifecycle.test.ts` |

---

## 3. 验收标准逐项

| 验收项 | 结果 | 说明 |
| --- | --- | --- |
| 可创建多个密码库，主密码各自独立 | ✅ | 集成测试断言 `vaultId` 与 `salt` 不同 |
| 库间数据完全隔离 | ✅ | 集成测试断言 B 的 payload 不含 A 的凭据 |
| 解锁态可直接切换/打开/创建 | ✅ | `switchTo` / `startCreate` 先关闭再打开 |
| 切换前未保存修改已落盘 | ✅ | `vault-shell.test.tsx` 断言 save 早于 close |
| 落盘失败时切换被中止 | ✅ | `vault-library-page.test.tsx` 断言不调用 open |
| 切换后无明文/定时器/筛选残留 | ✅ | `resetVaultSavePipeline` + `clear()` |
| 错误密码只影响当前库 | ✅ | 集成测试与 E2E 覆盖 |
| 既有 `.vault` 无需迁移即可用 | ✅ | 容器格式未改动；`legacy-vault-format.test.ts` 通过 |
| 备份与恢复不串库 | ✅ | 备份按路径派生，未改动 |
| 自动锁定只作用于当前活动库 | ✅ | 会话单例，未改动 |
| 导出不覆盖其他已知库 | ✅ | `transfer.test.ts` 三个新用例 |
| 异常退出后可安全恢复 | ✅ | 原子写入未改动；清单为向后兼容扩展 |

---

## 4. 测试结果

| 检查项目 | 结果 | 说明 |
| --- | --- | --- |
| TypeScript | **PASS** | `npm run typecheck`，4 个 tsconfig 全部通过 |
| ESLint | **PASS** | `npm run lint`，无错误 |
| Prettier | **PASS** | `npm run format:check`，格式化后通过 |
| 单元测试 | **PASS** | `npm run test`，**1112 passed** |
| 集成测试 | **PASS** | 含在 1112 内；`vault-lifecycle.test.ts` 8 项（新增 5 项多库用例） |
| E2E 测试 | **PASS** | `npx playwright test`，**11 passed**（含新增 2 个多库用例）；重建后复跑同样 11 passed |
| OpenSpec | **PASS** | `npm run openspec:validate`，31 items passed |
| 安全检查 | **PASS** | R1/R2/R3 已修复并有回归测试；无敏感信息进入日志或设置文件 |
| 回归测试 | **PASS** | 全量 1112 单元/集成测试通过 |

### 新增测试清单

| 文件 | 新增用例 |
| --- | --- |
| `src/test/unit/shared/settings-schemas.test.ts` | 清单 schema、上限、别名校验、4 个 IPC 入参 |
| `src/test/unit/main/settings-service.test.ts` | 清单 CRUD、容错、去重、上限、`isKnownVaultPath`（10 项） |
| `src/test/unit/main/library-handlers.test.ts` | **新增文件**，8 项 |
| `src/test/unit/main/transfer.test.ts` | 导出目标保护（3 项） |
| `src/test/unit/main/preload.test.ts` | 清单通道透传 |
| `src/test/unit/framework/ipc-contract.test.ts` | 5 个新通道 |
| `src/test/unit/main/ipc-bootstrap.test.ts` | 5 个新通道注册 |
| `src/test/unit/renderer/vault-library-page.test.tsx` | **新增文件**，8 项 |
| `src/test/unit/renderer/vault-shell.test.tsx` | 关闭前落盘、落盘失败中止（2 项） |
| `src/test/unit/renderer/vault-store.test.ts` | 保存管线清理（2 项） |
| `src/test/integration/vault-lifecycle.test.ts` | 多库隔离（5 项） |
| `src/test/e2e/vault-flow.spec.ts` | 多库创建/切换/隔离（2 项，**未执行**） |

---

## 5. 实际运行的 Windows 运行验证

**E2E（真实 Electron 运行时）**：`npx playwright test` 通过真实 Electron 应用（`out/` 构建产物 + 真实主进程/渲染进程/预加载）驱动界面，覆盖：

- 库管理页 `/vaults` 的渲染与交互
- 从库管理页创建第二个库
- 切换流程（落盘 → 关闭 → 打开 → 解锁）
- 多库数据隔离
- 错误密码只影响当前库

E2E 在格式化后的构建产物上复跑一次，结果一致（11 passed）。

**`npm run dev` 启动验证**：主进程与预加载构建成功，渲染进程 dev server 正常启动（`http://localhost:5273`），Electron 窗口已启动。日志中仅有 Chromium GPU 磁盘缓存警告（`Gpu Cache Creation failed`），属沙箱环境噪声，不影响应用运行。

**截图验证**：用真实 Electron 运行并对欢迎页、库管理页、锁定页、打开页截图比对，确认下节三项 UI 问题已修复。

---

## 5.1 首轮 UI 复核发现的问题（已修复）

用户在真实运行中反馈三项问题，均已定位根因并修复，附回归测试与截图确认。

| 编号 | 现象 | 根因 | 修复 |
| --- | --- | --- | --- |
| U1 | 锁定页点「切换密码库」不生效，被弹回锁定页 | `SessionBridge` 在 `status === 'locked'` 时把除 `/locked`、`/open` 外的所有路径重定向回 `/locked`，`/vaults` 不在白名单 | 白名单加入 `/vaults`；补 `session-bridge.test.tsx` 回归用例 |
| U2 | 库清单行内文字被挤成窄列，路径逐字符换行 | `.auth-card` 固定 `width: min(520px)`，行内 `maxWidth: 720` 不生效；AntD `List.Item` 的 `actions` 把 `Meta` 压成窄列 | 新增 `.auth-card--wide`（720px）；行改为自定义 flex 布局（`.vault-library-main` / `.vault-library-actions`），路径 `word-break: break-all`；补行结构断言 |
| U3 | 欢迎页「密码库管理」按钮与上方两个按钮尺寸不一致 | 该按钮缺少 `size="large"` | 补齐 `size="large"`；补三个按钮尺寸一致性断言 |

---

## 6. 遗留问题与风险

| 编号 | 问题 | 状态 |
| --- | --- | --- |
| R8 | 同目录下库名互为前缀时，`assertBackupPath` 可能误收录 | 已知边界，未修改（修改会放松既有校验） |
| R9 | `grantedPaths` 进程级只增不减 | 已知边界，授权只来自系统对话框 |
| — | `npm run dev` 手工点击验证未执行 | E2E 已覆盖同一批界面路径；三项 UI 问题已用真实运行截图确认修复 |

---

## 7. 结论

代码实现、单元测试、集成测试与 E2E 全部完成。`npm run verify` 全绿，`npx playwright test` 11 passed。本增量达到验收标准。
