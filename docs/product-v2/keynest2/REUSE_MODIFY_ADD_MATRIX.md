# KeyNest 2.0 · 复用 / 修改 / 新增矩阵（阶段 0 只读审计）

- 审计日期：2026-12-24 · 基线：`main` @ `3568484`
- 判定规则（据 `01-仓库审计.md`）：
  - **复用**：现有实现满足安全要求、测试充分、接口稳定。
  - **修改**：已有实现可扩展但缺边界、兼容或可测试性。
  - **新增**：不存在能力，或现有实现不适合安全边界。
  - **替换**：仅在有明确缺陷、威胁模型依据、迁移和回滚方案时提出；不得自行执行。

## 1. 按 2.0 模块

| 2.0 模块 | 判定 | 现有实现 | 缺口/动作 |
| --- | --- | --- | --- |
| 现有密码管理中心（CRUD/分类标签/搜索/收藏/详情/多账号/掩码/复制） | **复用** | `credential-management`、`credential-actions`、`credential-search`、`ui-design-system` | 无 |
| 会话/锁定/剪贴板/日志/安全基线 | **复用** | `vault-session`、`clipboard-safety`、`app-logging`、`app-security-hardening` | 无 |
| 加密核心（KDF/密钥层级/AEAD/AAD/原子写入） | **复用（冻结）** | `crypto.ts`、`vault-file.ts` | 不得改参数/格式 |
| 备份恢复中心（自动/手动备份、完整性验证、恢复） | **修改** | `backups.ts`（`pre-import`/`pre-rekey`/`.bak`） | 扩展自动备份策略、校验、恢复流程 |
| 导入导出（CSV/JSON + 第三方适配器） | **修改** | `transfer.ts`、`merge.ts`（仅 `.vault`） | 新增明文适配器、预览、字段映射 |
| 迁移（schemaVersion 升级/回滚） | **修改/新增** | `migrations/index.ts`（空壳） | 实现幂等迁移 + 加密备份 + 失败保原文件 |
| 写入一致性（统一锁/队列、多实例保护） | **修改** | `session.saveChain` + 单实例锁 | 引入跨进程 FileLock |
| 密码生成器 | **新增** | 无 | CSPRNG（`crypto.randomBytes`） |
| 密码历史 | **新增** | 无 | 扩展 payload schema + 迁移 |
| 回收站（软删除/恢复/永久删除） | **新增** | 无（现为硬删除） | 扩展 payload schema + 迁移 |
| 安全中心（弱/重复/长期未更新/缺网址） | **新增** | 无 | 纯函数 + 本地字典 |
| 浏览器扩展 + Native Messaging host | **新增** | 无 | 阶段 4/5 |
| Pro 授权（Ed25519 验签/激活/设备解绑） | **新增** | 无 | 与 vault 完全分离 |
| Windows 签名/自动更新 | **新增** | 无 | 阶段 8 |

## 2. 按目标架构层（`03-架构与安全.md` §1）

| 目标层 | 判定 | 现有对应 |
| --- | --- | --- |
| UI 层 | 复用 | `src/renderer/src/**` |
| 应用服务层 · CredentialService | 复用 | `vault-store` + `handlers.ts` |
| 应用服务层 · BackupService | 修改 | `backups.ts` |
| 应用服务层 · ImportExportService | 修改 | `transfer.ts` + `merge.ts` |
| 应用服务层 · PasswordGeneratorService | 新增 | — |
| 应用服务层 · PasswordHistoryService | 新增 | — |
| 应用服务层 · TrashService | 新增 | — |
| 应用服务层 · SecurityAuditService | 新增 | — |
| 应用服务层 · BrowserIntegrationService | 新增 | — |
| 应用服务层 · LicenseService | 新增 | — |
| 应用服务层 · UpdateService | 新增 | — |
| 安全核心 | 复用（冻结） | `crypto.ts` + `vault-file.ts` |
| 存储层 · VaultRepository | 复用 | `vault-file.ts` |
| 存储层 · BackupRepository | 修改 | `backups.ts` |
| 存储层 · MigrationRunner | 新增 | `migrations/index.ts`（空壳） |
| 存储层 · AtomicFileWriter | 复用 | `writeFileAtomic` |
| 存储层 · FileLock/SingleInstance | 修改 | 仅单实例锁 |
| 桌面桥接 · NativeHost/MessageSchema/OriginAllowlist/… | 新增 | — |
| 商业化层 · LicenseVerifier/… | 新增 | — |

## 3. 按现有 OpenSpec 能力（`openspec/specs/`）

| 现有能力 spec | 2.0 判定 | 说明 |
| --- | --- | --- |
| `vault-file` | 复用 | 容器/原子写入 |
| `vault-session` | 复用 | 会话/自动锁定 |
| `credential-management` | 复用 | CRUD |
| `credential-actions` | 复用 | 复制/打开/快捷登录 |
| `credential-search` | 复用 | 搜索/筛选 |
| `clipboard-safety` | 复用 | 剪贴板清除 |
| `vault-transfer` | 修改 | 扩展第三方导入 |
| `app-settings` | 复用 | 设置持久化 |
| `backup-reminder` | 修改 | 扩展为备份中心 |
| `app-logging` | 复用 | 脱敏日志 |
| `app-security-hardening` | 复用 | 安全基线 |
| `ui-design-system` | 复用 | 设计 token |
| `e2e-smoke` | 复用 | E2E 冒烟 |
| `performance-budget` | 复用 | 性能基准 |
| `release-delivery` | 修改 | 扩展签名/更新 |

## 4. 明确不做（防止范围扩散）

- 不更换 KDF/AEAD/密钥层级/AAD/nonce 规则/文件格式。
- 不引入服务端、数据库、云同步、账号体系、遥测、崩溃上报、自动更新（除阶段 8 明确范围）。
- 不引入第三方密码学实现；只允许 Node 官方 `crypto`。
- 不为商业化锁住用户数据；授权服务故障不得影响 vault 访问。
- 不以 2.0 为理由重写现有加密核心。