# 多密码库管理 · 需求文档

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **文档状态**：需求已确认，待实现
- **上游依据**：`REQUIREMENTS.md` v0.2、`TECHNICAL_DESIGN.md` D18 与文末「v0.2 需求修订」、`AGENTS.md`
- **对应 OpenSpec change**：待创建（`add-multi-vault-management`）

---

## 1. 背景

当前 KeyNest 支持「打开任意 `.vault` 文件」，但同一时间只能有一个活动会话：解锁态下既不能打开另一个库，也不能创建第二个库。用户要在两个库之间来回使用时，必须反复执行「关闭 → 重新选择文件 → 重新输入主密码」，且关闭前不会落盘未保存修改。

本增量在**不改变加密核心与容器格式**的前提下，增加「密码库清单 + 切换器」，让用户在一个客户端内管理多个相互独立的密码库。

---

## 2. 现状（实测，非文档转述）

| 维度 | 实测结论 | 证据 |
| --- | --- | --- |
| 容器格式 | `PWVB` + u16 版本 + u32 头长 + JSON 头 + AES-256-GCM 密文；`vaultId` 同时存在于 header 与 `payload.vault.id`，解锁时双向校验 | `src/main/services/crypto.ts` |
| 密钥层级 | scrypt(N=65536,r=8,p=1,dkLen=32) → KEK；随机 32B DEK；GCM 包裹 DEK | `src/main/services/crypto.ts` |
| 会话 | `SessionService` 单例，只持有 1 组 `filePath/header/dek/payload/snapshot` 与 1 把会话锁 | `src/main/services/session.ts` |
| 解锁态打开 | **被拒绝**：`status === 'unlocked'` 时抛 `E_INVALID_INPUT` | `session.ts:163` |
| 解锁态创建 | **被拒绝**：要求 `status ∈ {welcome, boot}` | `session.ts:137` |
| 写入锁 | `<vault>.lock`，`wx` 独占创建，PID 存活判定，进程内引用计数 | `src/main/services/file-lock.ts` |
| 备份 | 按库路径派生：同目录 + `<库名>.backup-<时间戳>.vault`，保留 5 份 | `src/main/services/backups.ts` |
| 自动备份 | 按路径校验 `snapshot.filePath === vaultPath` | `src/main/index.ts` |
| 库清单 | 仅 `settings.json` 的 `recentVaults`（上限 5，**只存路径，不存显示名**） | `src/shared/constants.ts`、`src/main/services/settings.ts` |
| 重命名 | 只能改加密 payload 内的 `vault.name`，必须解锁，且不改磁盘文件名 | `src/renderer/src/stores/vault-store.ts` |
| 关闭 | `session.close()` 立即 `clearSensitive()`；**渲染进程不先 flush** | `src/renderer/src/components/layout/VaultShell.tsx:100` |
| 导出 | 目标路径只校验「≠ 当前库路径」 | `src/main/services/transfer.ts:50` |
| 桥接 | `GET_VAULT_STATUS` / `GET_MATCHES` / `GET_FILL_DATA` 均绑定唯一会话 | `src/main/services/browser-bridge.ts` |

---

## 3. 目标

1. 用户可在一个客户端内创建、打开、切换、重命名、移除多个密码库。
2. 每个密码库保持独立的 `.vault` 文件、主密码、salt、DEK、KEK、加密数据与备份。
3. 一个密码库出错不影响其他密码库。
4. **不修改 `.vault` 容器格式**，不改变 KDF、AEAD、密钥层级、AAD、nonce 规则与字节布局。
5. 既有单密码库用户无感升级。

---

## 4. 术语

| 术语 | 定义 |
| --- | --- |
| 密码库 | 一个 `.vault` 加密文件及其全部内容。 |
| 活动密码库 | 当前会话正在打开（locked 或 unlocked）的那个库。 |
| 库清单 | `settings.json` 中登记的非敏感元数据列表，用于展示与切换。 |
| 本地别名 | 库清单条目的 `alias` 字段，用户自定义的显示名，明文存储，不含凭据内容。 |
| 切换 | 关闭当前活动库并打开另一个库的完整流程。 |

---

## 5. 功能需求

### FR-MV-001 创建密码库

系统 SHALL 允许用户创建新的 `.vault` 文件，填写名称（1–64 字符）、主密码（≥8 字符）、确认主密码与自动锁定时间。创建成功后 SHALL 直接进入解锁态，并 SHALL 把该库登记进库清单。

**解锁态下也 SHALL 允许创建**：此时系统 SHALL 先按 FR-MV-004 的规则处理当前库的未保存修改，再执行创建。

#### Scenario: 解锁态下创建第二个库
- **WHEN** 用户已解锁库 A，在库管理页点击「创建密码库」并完成表单
- **THEN** 系统先落盘库 A 的未保存修改，再创建库 B 并切换到库 B 的解锁态

#### Scenario: 创建失败不留痕
- **WHEN** 文件写入失败
- **THEN** 系统清理临时文件，保持原会话状态，不留下半成品文件

### FR-MV-002 打开密码库

系统 SHALL 允许用户通过系统文件对话框选择 `.vault` 文件，先校验容器 Header 并进入锁定态，再要求输入主密码。**解锁态下打开另一个库 SHALL 走切换流程（FR-MV-004）**，不得直接替换当前会话。

#### Scenario: 解锁态下打开另一个库
- **WHEN** 用户已解锁库 A，选择打开库 B
- **THEN** 系统按切换流程处理，最终进入库 B 的锁定态

#### Scenario: 错误密码不影响其他库
- **WHEN** 用户在库 B 的解锁页输入错误主密码
- **THEN** 系统返回 `E_BAD_PASSWORD_OR_CORRUPT`，库 A 的会话与文件均不受影响

### FR-MV-003 密码库清单

系统 SHALL 在 `settings.json` 中维护库清单，条目包含 `path`、`alias`、`addedAt`、`lastOpenedAt`。清单 SHALL NOT 包含任何凭据内容、密码、PIN、卡号或备注。

系统 SHALL 在欢迎页、侧栏与锁定页提供库清单入口。

#### Scenario: 展示库清单
- **WHEN** 用户打开库管理页
- **THEN** 系统按 `lastOpenedAt` 倒序展示全部条目，显示名称、路径与最近打开时间

#### Scenario: 未解锁时显示名称
- **WHEN** 某条目未解锁且未设置别名
- **THEN** 系统显示文件名，不尝试解密

#### Scenario: 条目损坏被隔离
- **WHEN** `settings.json` 中某条目字段缺失或类型错误
- **THEN** 系统丢弃该条目，其余条目与其余设置项不受影响

### FR-MV-004 切换密码库

系统 SHALL 支持在当前活动库与目标库之间切换。切换 SHALL 按以下顺序执行：

1. 落盘当前库的未保存修改（`flushVaultSave`）。
2. 若落盘失败，**中止切换**并显示固定错误，保持当前会话不变。
3. 关闭当前库：清零 DEK、清空 payload、释放会话锁、清理本应用持有的剪贴板内容。
4. 打开目标库并进入锁定态。
5. 更新 `lastVaultPath` 与目标条目的 `lastOpenedAt`。

切换后系统 SHALL NOT 残留上一个库的明文、待保存定时器或界面筛选状态。

#### Scenario: 切换成功
- **WHEN** 用户从已解锁的库 A 切换到库 B
- **THEN** 库 A 的修改已落盘，库 A 的 DEK 已清零，界面进入库 B 的解锁页

#### Scenario: 保存失败中止切换
- **WHEN** 切换前落盘失败（如 `E_FILE_MODIFIED`）
- **THEN** 系统保持库 A 的解锁态，显示固定错误，不打开库 B

#### Scenario: 切换后无残留
- **WHEN** 切换完成
- **THEN** 渲染进程的 vaultStore 为空、无待执行的保存定时器、界面筛选已重置

### FR-MV-005 重命名

系统 SHALL 支持修改库清单条目的本地别名，**无需解锁**。本地别名 SHALL 去首尾空白、必填、1–64 字符，允许与其他库重名。

系统 SHALL 保留既有能力：解锁状态下可在设置页修改加密 payload 内的 `vault.name`。

显示名优先级 SHALL 为：`alias` → 已解锁时的 `payload.vault.name` → 文件名。

#### Scenario: 未解锁时设置别名
- **WHEN** 用户对未解锁的库设置别名「工作」
- **THEN** 库清单立即显示「工作」，磁盘文件与加密内容均不变

#### Scenario: 别名与库内名称并存
- **WHEN** 某库设置了别名「工作」，且其 payload 内 `vault.name` 为「我的密码库」
- **THEN** 清单显示「工作」，解锁后侧栏显示「工作」

### FR-MV-006 从清单移除

系统 SHALL 允许用户把某条记录从库清单移除。移除 SHALL NOT 删除磁盘上的 `.vault` 文件、备份或安全备份。

#### Scenario: 移除当前活动库
- **WHEN** 用户对当前活动库执行「从清单移除」
- **THEN** 系统先关闭该库，再从清单移除，文件保留在磁盘

### FR-MV-007 关闭密码库

系统 SHALL 允许用户关闭当前活动库并返回欢迎页。关闭 SHALL 释放会话与密钥、清除渲染层数据，但 SHALL NOT 删除文件。关闭前 SHALL 先落盘未保存修改。

### FR-MV-008 查看文件位置

系统 SHALL 允许用户在库管理页查看当前活动库或清单条目的文件绝对路径，并可调用系统文件管理器定位该文件。

### FR-MV-009 独立备份与恢复

每个密码库的备份与恢复 SHALL 只作用于该库自身。备份页 SHALL 显著显示当前库的名称与路径。

#### Scenario: 恢复前确认目标库
- **WHEN** 用户在某库的备份页执行恢复
- **THEN** 二次确认弹窗中 SHALL 包含当前库名称与路径

### FR-MV-010 异常处理

系统 SHALL 对以下情形给出明确错误且不破坏数据：

| 情形 | 期望行为 |
| --- | --- |
| 库文件被删除 | `E_FILE_NOT_FOUND`，清单条目保留，提示用户重新选择 |
| 库文件被移动 | 同上 |
| 库文件损坏 | `E_FILE_CORRUPT`，不覆盖文件 |
| 库文件被其他进程占用 | `E_FILE_LOCKED` |
| 文件被外部修改 | `E_FILE_MODIFIED`，不覆盖 |
| 切换过程中程序崩溃 | 下次启动回到欢迎页，清单完整，无半成品状态 |
| 保存过程中异常退出 | 原子写入保证文件为旧版或新版，不会出现半截文件 |
| 格式升级失败 | 保持锁定态，原文件不变，`pre-migration` 备份保留 |

---

## 6. 安全需求

- 不同密码库之间必须使用独立密钥材料，切换时不得复用。
- 主密码、KEK、DEK 不得持久化，不得进入日志，不得暴露给渲染进程或浏览器扩展。
- 切换与关闭时必须清零 DEK 并清空渲染进程明文。
- 库清单只允许存放路径、别名与时间戳，不得存放任何凭据内容。
- 导出目标路径不得命中任何已知密码库路径，避免覆盖其他库。
- 既有安全基线（`contextIsolation`、`sandbox`、`nodeIntegration: false`、CSP `connect-src 'none'`）不得放宽。

---

## 7. 验收标准

- [ ] 可以创建多个密码库，且每个库可设置不同主密码。
- [ ] 不同密码库之间的数据完全隔离：A 的凭据不会出现在 B 中。
- [ ] 可以在解锁态下直接切换、打开或创建另一个库。
- [ ] 切换前未保存修改已落盘；落盘失败时切换被中止。
- [ ] 切换后无上一个库的明文、定时器或筛选残留。
- [ ] 错误密码只影响当前库，不影响其他库。
- [ ] 原有 `.vault` 文件无需迁移即可正常使用。
- [ ] 备份与恢复不会串库。
- [ ] 自动锁定只对当前活动库生效。
- [ ] 导出不会覆盖其他已知密码库。
- [ ] 进程异常退出后能够安全恢复，库清单完整。
- [ ] `npm run verify` 全部通过；`npm run test:e2e` 通过。

---

## 8. 不在范围内

- 多会话并存（同一时间解锁多个库）。
- 修改 `.vault` 容器格式或 payload `schemaVersion`。
- 密码库云同步、多人协作、权限体系。
- 库内凭据的跨库复制或合并（由既有导入功能承担）。
- 系统托盘（第三阶段）。
- 浏览器扩展的智能填充（第四阶段）。
