# Design

## Context

现状约束（详见 `docs/features/multi-vault/` 与 `TECHNICAL_DESIGN.md` D18）：

- `.vault` 容器自描述：`vaultId` 同时存在于 header 与 `payload.vault.id`，解锁时双向校验；每个文件独立持有 salt / KEK / DEK，不存在全局密钥或注册表。
- `SessionService` 是单例，只持有 1 组 `filePath/header/dek/payload/snapshot` 与 1 把会话锁；解锁态下 `open()` 抛 `E_INVALID_INPUT`，`create()` 要求 `welcome`/`boot`。
- 写入锁按路径派生（`<vault>.lock`），备份按路径派生（同目录 + `<库名>.backup-<时间戳>.vault`），自动备份按 `snapshot.filePath === vaultPath` 校验。
- `SessionService.performSave` 比对 `payload.vault.id !== header.vaultId` 并抛 `E_INVALID_PAYLOAD`，是跨库写入的硬闸门。
- `settings.ts` 的 `load()` 在 `recovered.version < SETTINGS_VERSION` 时强制把 `openLastVaultOnStart` 设为 `true`。
- `vault-store.ts` 的 `saveTimer` / `saveChain` 是模块级单例，不随 `clear()` 重置。
- `transfer.ts` 的导出目标只校验「≠ 当前库路径」。

## Goals / Non-Goals

**Goals:**

- 在不改动加密核心与容器格式的前提下，提供库清单与切换器。
- 修复两处既有缺陷：导出覆盖其他库、关闭/切换丢失未保存修改。
- 让既有单库用户无感升级。

**Non-Goals:**

- 多会话并存（同一时间解锁多个库）。
- 修改 `.vault` 容器格式、payload `schemaVersion`、桥接协议或扩展。
- 跨库凭据复制或合并（由既有导入功能承担）。
- 引入新依赖。

## Decisions

### D1 · 单活动会话，而非并发会话

**选择**：沿用 D18，同一时间仅一个活动会话，新增库清单与切换器。

**理由**：加密核心零改动；主进程内存中始终只有 1 个 DEK，锁定清理语义不变；桥接 `GET_MATCHES` / `GET_FILL_DATA` 语义无歧义，第四阶段无需扩展协议；库间隔离由文件级密钥 + 文件级锁 + 原子写入保证。

**备选**：多会话并存。需要把 `SessionService` 改为多实例、主进程同时持有多个 DEK、桥接协议增加库标识，安全面与改动量显著扩大，且与 D18 冲突。

### D2 · 库清单位于 `settings.json`，不新增文件

**选择**：新增 `vaultLibrary: VaultLibraryEntry[]`，条目为 `{ path, alias, addedAt, lastOpenedAt }`。

**理由**：清单是非敏感元数据，与既有 `recentVaults` 同级；`recoverSettings` 已有逐字段容错；不引入数据库或新文件（`AGENTS.md` §1）。

**备选**：独立 `vaults.json`。多一个文件、多一套容错与原子写入逻辑，收益不明显。

### D3 · 不提升 `SETTINGS_VERSION`

**选择**：保持 `SETTINGS_VERSION = 2`，只把 `vaultLibrary` 加入 `SETTINGS_FIELDS` 与 `appSettingsFieldSchemas`。

**理由**：`load()` 在版本回退时会强制把 `openLastVaultOnStart` 设为 `true`，提升版本号会覆盖所有现存用户的偏好。

**备选**：提升版本并改写迁移逻辑。需要同时修改迁移条件，风险高于收益。

### D4 · 切换由渲染进程编排

**选择**：`flushVaultSave()` → `vault:close` → `vault:open` → 导航到解锁页。

**理由**：脏数据只存在于渲染进程（500ms 防抖定时器），主进程无法代为保存。

**备选**：主进程 `vault:switch`。主进程拿不到渲染进程的脏数据，仍需渲染进程先 flush，等于多一层无收益的封装。

### D5 · 显示名优先级 `alias ?? payload 名称 ?? 文件名`

**选择**：本地别名优先，其次已解锁时的 payload 名称，最后文件名。

**理由**：未解锁时无法知道 payload 名称；别名让清单在未解锁时也可读，且重命名无需解锁。

**备选**：只用 payload 名称。未解锁时只能显示文件名，重命名必须解锁，与「密码库重命名」需求不符。

### D6 · 导出目标校验扩展为「不得命中任何已知库路径」

**选择**：已知路径 = 库清单 ∪ 最近列表 ∪ 当前会话路径，比较时 Windows 小写化。

**理由**：多库后用户可能把 A 导出到 B 的路径，`writeFileAtomic` 会静默覆盖 B。

**备选**：只依赖系统保存对话框的覆盖提示。对话框不感知「这是另一个密码库」，提示文案无法表达风险。

### D7 · 切换时主动清理保存定时器

**选择**：切换前 `clearSaveTimer()` 并重置 `saveChain`，切换后 `useVaultStore.clear()` + `useUiStore.resetFilters()`。

**理由**：`saveTimer` / `saveChain` 是模块级单例。残留定时器触发时 `performSave` 会因 vaultId 不匹配抛 `E_INVALID_PAYLOAD`——不会写错库，但会弹出误导性保存错误。

**备选**：依赖主进程 vaultId 闸门兜底。闸门必须保留，但不能替代主动清理。

## Risks / Trade-offs

- **[导出覆盖其他库]** → 新增 D6 的路径校验，并加回归测试。
- **[切换丢失未保存修改]** → 切换与关闭前强制 `flushVaultSave()`，失败即中止；同时修复既有的「关闭密码库」路径。
- **[切换后渲染进程残留]** → D7 主动清理；主进程 vaultId 闸门保留为最后防线。
- **[库清单元数据明文持久化]** → 清单只允许路径、别名与时间戳；在 `docs/PRIVACY.md` 与设置页说明。
- **[未解锁库显示名不可知]** → 由别名解决；无别名时回退文件名，与现状一致。
- **[同目录下库名互为前缀]** → `assertBackupPath` 用前缀匹配，理论上可能误收录。概率极低且需用户主动构造文件名，记录为已知边界，不放松既有校验。
- **[路径授权只增不减]** → `grantedPaths` 为进程级 Set。授权只来自系统对话框，不构成越权。
- **[清单容量]** → 上限 50 条，防止 `settings.json` 无界增长（`SETTINGS_MAX_BYTES = 64 KiB`）。

## Migration Plan

- **数据迁移**：无。`.vault` 容器格式与 `schemaVersion` 不变；`settings.json` 为向后兼容扩展，旧文件缺少 `vaultLibrary` 时按空处理。
- **既有用户**：`recentVaults` 保留为降级兼容视图；首次打开某库时自动补建清单条目。
- **回滚**：直接回退到上一版本即可。旧版忽略未知字段 `vaultLibrary`，`.vault` 文件与凭据不受影响；唯一不可逆项是降级后别名不可见（字段仍保留在 `settings.json` 中，升级后恢复）。
- **部署**：随常规版本发布，无额外步骤。

## Open Questions

无。四项关键决策（会话模型、显示名语义、未保存修改处理、文档规划）已由用户确认。
