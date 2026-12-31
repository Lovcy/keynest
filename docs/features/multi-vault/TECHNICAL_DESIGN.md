# 多密码库管理 · 技术设计

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **上游依据**：`TECHNICAL_DESIGN.md` D18、文末「v0.2 需求修订」、`AGENTS.md` §2 架构分层
- **对应需求**：`docs/features/multi-vault/REQUIREMENTS.md`

---

## 1. 核心决策

### D-MV-1 会话模型：同一时间仅一个活动会话

沿用 `TECHNICAL_DESIGN.md` D18 的既有决策，在其上增加「库清单 + 切换器」，**不引入并发会话**。

理由：

1. 加密核心（`crypto.ts` / `vault-file.ts` / `session.ts`）无需改动，不触碰 KDF、AEAD、密钥层级、AAD、nonce 规则与容器字节布局。
2. 主进程内存中始终只有 1 个 DEK，锁定清理语义不变。
3. 桥接 `GET_MATCHES` / `GET_FILL_DATA` 语义天然无歧义，第四阶段无需扩展协议。
4. 库之间的隔离由「文件级独立密钥 + 文件级写入锁 + 原子写入」保证，而非并发会话。

### D-MV-2 库清单位于 `settings.json`

库清单是**非敏感元数据**，与既有 `recentVaults` 同级存放，不新增独立文件、不引入数据库（遵守 `AGENTS.md` §1）。

### D-MV-3 切换由渲染进程编排

脏数据只存在于渲染进程（500ms 防抖的 `saveTimer`），主进程无法代为保存。因此切换流程由渲染进程编排，主进程只提供既有原语（`vault:close` / `vault:open`）。

### D-MV-4 不修改 `.vault` 容器格式

`vaultId` 已同时存在于 header 与 payload，容器自描述，多库无需任何格式变更。`schemaVersion` 保持 5。

---

## 2. 切换流程

```
VaultLibraryPage 点击「切换」
  │
  ├─ 1. flushVaultSave()                       // 渲染进程：清定时器 + 立即入队保存
  │       └─ 失败 → 中止，显示固定错误，保持当前会话
  │
  ├─ 2. window.workbench.vault.close()         // 主进程：clearSensitive + 释放会话锁 + 清剪贴板
  │
  ├─ 3. window.workbench.vault.open({ path })  // 主进程：读 Header → status = 'locked'
  │
  ├─ 4. settings.recordRecentVault(path)       // 更新 lastVaultPath 与 lastOpenedAt
  │
  └─ 5. 渲染进程清理 + 导航
          ├─ useVaultStore.clear()             // 清空 payload 与待保存定时器
          ├─ useUiStore.resetFilters()
          └─ navigate('/open')
```

### 2.1 为什么必须先 flush

`vault-store.ts` 的 `saveTimer` / `saveChain` 是**模块级单例**。若直接 `vault:close`，主进程 `session.close()` 会立即 `clearSensitive()`，而渲染进程的防抖定时器尚未触发，窗口期内（默认 500ms）的修改会丢失。这是既有缺陷（`VaultShell.handleClose` 同样存在），本增量一并修复。

### 2.2 为什么不会写错库

即使残留的定时器触发，`SessionService.performSave` 会比对 `payload.vault.id !== header.vaultId` 并抛 `E_INVALID_PAYLOAD`，**不会写入新库**。但该错误会经 `saveError` 事件弹出误导性提示，因此仍必须主动清理定时器。

---

## 3. 数据结构

```ts
/** 密码库清单条目：只含非敏感元数据，不含任何凭据内容。 */
export interface VaultLibraryEntry {
  /** 规范化后的绝对路径；Windows 下比较时小写化。 */
  path: string
  /** 用户本地显示名；null 表示未设置。 */
  alias: string | null
  addedAt: IsoDateTime
  lastOpenedAt: IsoDateTime | null
}
```

`settings.json` 变更见 `DATA_MODEL.md`。

---

## 4. IPC 契约

新增 5 个通道，命名遵循 `domain:action`，全部返回 `Result<T>`，主进程用 zod 二次校验。

| 通道 | 入参 | 出参 | 说明 |
| --- | --- | --- | --- |
| `vault:library-list` | 无 | `VaultLibraryEntry[]` | 按 `lastOpenedAt` 倒序；不含凭据 |
| `vault:library-add` | `{ path, alias? }` | `VaultLibraryEntry[]` | `path` 必须已通过系统对话框授权且扩展名为 `.vault` |
| `vault:library-remove` | `{ path }` | `VaultLibraryEntry[]` | 只移除清单记录，不删文件 |
| `vault:library-rename` | `{ path, alias }` | `VaultLibraryEntry[]` | `alias` 去空白、1–64 字符 |
| `vault:reveal-path` | `{ path }` | `void` | 定位已知密码库文件；`path` 必须命中清单、最近列表或当前会话 |

**必须同步 5 处**（`AGENTS.md` §2）：通道常量、IPC 类型、preload、主进程 handler、契约测试。

复用既有 `dialog:pick-vault` 完成「添加密码库」的路径授权，不新增对话框通道。

### 4.1 错误码

沿用既有错误码，不新增：`E_INVALID_INPUT`、`E_FILE_NOT_FOUND`、`E_FILE_CORRUPT`、`E_FILE_LOCKED`、`E_FILE_MODIFIED`、`E_LOCKED`、`E_SAVE_FAILED`。

---

## 5. 显示名优先级

```
alias ?? (已解锁时的 payload.vault.name) ?? 文件名
```

- 未解锁且无别名 → 显示文件名（与现状一致）。
- 已解锁且无别名 → 显示 payload 内名称。
- 设置别名后 → 一律显示别名，无需解锁。

侧栏、首页标题、锁定页提示、导出默认文件名统一走该优先级。

---

## 6. 预计修改文件

### 主进程
| 文件 | 改动 |
| --- | --- |
| `src/main/services/settings.ts` | 库清单 CRUD；`recordRecentVault` 同步 `lastOpenedAt` |
| `src/main/services/transfer.ts` | 导出目标不得命中任何已知库路径 |
| `src/main/ipc/library-handlers.ts` | **新增**：5 个库清单 handler |
| `src/main/ipc/index.ts` | 注册新通道 |
| `src/main/ipc/transfer-handlers.ts` | 注入 `isKnownVaultPath` |

### 共享层
| 文件 | 改动 |
| --- | --- |
| `src/shared/types/settings.ts` | `VaultLibraryEntry` |
| `src/shared/schemas/settings.ts` | 条目 schema、上限、别名校验 |
| `src/shared/constants.ts` | `VAULT_LIBRARY_LIMIT = 50` |
| `src/shared/ipc-channels.ts` | 4 个新通道 |
| `src/shared/types/ipc.ts` | `WorkbenchApi` 扩展 |

### Preload
| 文件 | 改动 |
| --- | --- |
| `src/preload/index.ts` | `vault.library*` |

### 渲染进程
| 文件 | 改动 |
| --- | --- |
| `src/renderer/src/stores/vault-store.ts` | 切换时清理定时器与保存链 |
| `src/renderer/src/stores/session-store.ts` | 库清单状态 |
| `src/renderer/src/routes/VaultLibraryPage.tsx` | **新增**：库管理页 |
| `src/renderer/src/App.tsx` | 新增 `/vaults` 路由 |
| `src/renderer/src/routes/EntryRedirect.tsx` | 欢迎态可跳转 `/vaults` |
| `src/renderer/src/routes/WelcomePage.tsx` | 库清单入口 |
| `src/renderer/src/components/layout/VaultShell.tsx` | 关闭前 flush；切换入口 |
| `src/renderer/src/routes/LockedScreen.tsx` | 切换入口 |
| `src/renderer/src/routes/SettingsPage.tsx` | 查看文件位置、别名 |

### 测试
| 文件 | 改动 |
| --- | --- |
| `src/test/unit/main/settings-service.test.ts` | 库清单 CRUD、容错、上限 |
| `src/test/unit/main/settings-handlers.test.ts` | 4 个 handler 入参校验 |
| `src/test/unit/main/transfer.test.ts` | 导出覆盖其他库的回归 |
| `src/test/unit/framework/ipc-contract.test.ts` | 5 处同步门禁 |
| `src/test/unit/renderer/vault-library-page.test.tsx` | **新增** |
| `src/test/unit/renderer/vault-shell.test.tsx` | 切换清理 |
| `src/test/e2e/vault-flow.spec.ts` | 多库创建/切换/隔离 |

---

## 7 兼容性

| 维度 | 结论 |
| --- | --- |
| `.vault` 容器格式 | **不变**，`schemaVersion` 保持 5，无迁移、无回滚风险 |
| `settings.json` | 向后兼容扩展；**不得提升 `SETTINGS_VERSION`**（见 `DATA_MODEL.md`） |
| 既有用户 | `recentVaults` 可平滑转为库清单，无需任何操作 |
| 桥接协议 | 不变，`protocolVersion` 保持 1 |
| 扩展 | 不变 |

---

## 8. 风险与对策

见 `SECURITY_REVIEW.md`。核心两条：

- **R1 导出覆盖其他库**：`transfer.ts:50` 只校验「≠ 当前库路径」。对策：导出目标不得命中任何已知库路径。
- **R2 切换丢失未保存修改**：对策：切换与关闭前强制 `flushVaultSave()`，失败即中止。

---

## 9. 与既有 OpenSpec spec 的关系

| spec | 关系 |
| --- | --- |
| `vault-session` | 扩展：新增切换、解锁态打开/创建的行为 |
| `app-settings` | 扩展：新增库清单字段 |
| `vault-file` | **不变** |
| `vault-write-lock` | **不变** |
| `vault-migration` | **不变** |
| `vault-transfer` | 扩展：导出目标路径校验 |
| 新增 `vault-library` | 库清单的展示、切换、重命名、移除 |

实现完成后通过 `openspec-archive-change` 归档并同步主 specs。
