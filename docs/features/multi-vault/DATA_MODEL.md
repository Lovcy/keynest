# 多密码库管理 · 数据模型

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **上游依据**：`docs/features/multi-vault/TECHNICAL_DESIGN.md`

---

## 1. 新增类型

`src/shared/types/settings.ts`：

```ts
/** 密码库清单条目：只含非敏感元数据，不含任何凭据内容。 */
export interface VaultLibraryEntry {
  /** 规范化后的绝对路径；Windows 下比较时小写化。 */
  path: string
  /** 用户本地显示名；null 表示未设置，回退到 payload 名称或文件名。 */
  alias: string | null
  addedAt: IsoDateTime
  lastOpenedAt: IsoDateTime | null
}
```

`src/shared/types/settings.ts` 的 `AppSettings` 新增：

```ts
export interface AppSettings {
  // …既有字段不变…
  /** 密码库清单；只含路径、别名与时间戳。 */
  vaultLibrary: VaultLibraryEntry[]
}
```

---

## 2. `settings.json` 变更

### 2.1 变更后形态

```jsonc
{
  "settingsVersion": 2,
  "theme": "system",
  "openLastVaultOnStart": true,
  "lastVaultPath": "C:\\Users\\me\\Documents\\KeyNest\\工作.vault",
  "recentVaults": ["C:\\Users\\me\\Documents\\KeyNest\\工作.vault"],
  "windowBounds": { "width": 1280, "height": 800 },
  "backupReminderEnabled": true,
  "autoBackupEnabled": true,
  "vaultLibrary": [
    {
      "path": "C:\\Users\\me\\Documents\\KeyNest\\工作.vault",
      "alias": "工作",
      "addedAt": "2026-12-28T10:00:00.000Z",
      "lastOpenedAt": "2026-12-28T10:00:00.000Z"
    }
  ]
}
```

### 2.2 关键约束：不得提升 `SETTINGS_VERSION`

`src/main/services/settings.ts` 的 `load()` 中存在：

```ts
if (recovered.version < SETTINGS_VERSION) {
  recovered.settings.openLastVaultOnStart = true
  await this.persist(recovered.settings)
}
```

**若把 `SETTINGS_VERSION` 从 2 提升到 3，所有现存用户的 `openLastVaultOnStart` 会被强制改回 `true`**，覆盖用户已有偏好。

因此本次新增字段**保持 `SETTINGS_VERSION = 2`**，仅把 `vaultLibrary` 加入 `SETTINGS_FIELDS` 与 `appSettingsFieldSchemas`，由 `recoverSettings` 的逐字段容错机制处理缺失与损坏。

### 2.3 容错规则

| 情形 | 行为 |
| --- | --- |
| `vaultLibrary` 缺失 | 回退为 `[]`，不写盘 |
| `vaultLibrary` 不是数组 | 回退为 `[]` |
| 某条目 `path` 非法 | 丢弃该条目，其余保留 |
| 某条目 `alias` 非法 | 该条 `alias` 置 `null`，条目保留 |
| 某条目时间戳非法 | 该条时间戳置 `null` / 默认值，条目保留 |
| 条目数超过上限 | 截断至上限，保留 `lastOpenedAt` 最新的若干条 |
| 路径重复（大小写不敏感） | 去重，保留 `lastOpenedAt` 最新的一条 |

### 2.4 路径归一

- 统一 `resolve()` 为绝对路径。
- Windows 下比较键小写化（与既有 `settings.ts` 的 `pathKey` 一致）。
- 不使用 `realpath`，避免解析符号链接带来的 TOCTOU 差异。

---

## 3. 显示名解析

```
displayName(entry, sessionSnapshot) =
  entry.alias
  ?? (sessionSnapshot.filePath === entry.path ? sessionSnapshot.vaultName : null)
  ?? fileName(entry.path)
```

| 场景 | 显示 |
| --- | --- |
| 有别名 | 别名（无论是否解锁） |
| 无别名、当前库已解锁 | payload 内 `vault.name` |
| 无别名、未解锁 | 文件名 |

---

## 4. 与既有字段的关系

| 字段 | 关系 |
| --- | --- |
| `recentVaults` | **保留**，作为降级兼容视图；新逻辑以 `vaultLibrary` 为准 |
| `lastVaultPath` | 保留，语义不变（最近一次打开的库） |
| `payload.vault.name` | 保留，仍是加密权威名称；别名只是本地显示层 |

`recentVaults` 与 `vaultLibrary` 的同步规则：

- `recordRecentVault(path)` 同时更新 `lastVaultPath`、`recentVaults`（上限 5）与对应条目的 `lastOpenedAt`。
- 若路径不在 `vaultLibrary` 中，`recordRecentVault` 自动补建条目（`alias: null`）。
- `forgetRecentVault(path)` 只影响 `recentVaults` 与 `lastVaultPath`，**不影响 `vaultLibrary`**；从库清单移除走 `vault:library-remove`。

---

## 5. 容量上限

| 常量 | 值 | 说明 |
| --- | --- | --- |
| `VAULT_LIBRARY_LIMIT` | 50 | 库清单条目上限；超出时拒绝新增并返回 `E_INVALID_INPUT` |
| `RECENT_VAULTS_LIMIT` | 5 | 既有值，不变 |
| `vaultNameSchema` | 1–64 字符 | 别名复用同一校验 |

上限是防止 `settings.json` 无界增长的安全边界（`SETTINGS_MAX_BYTES = 64 KiB`），不是业务规则。

---

## 6. 兼容性矩阵

| 场景 | 行为 |
| --- | --- |
| 旧版 `settings.json`（无 `vaultLibrary`） | 回退 `[]`；首次打开某库时自动补建条目 |
| 新版 `settings.json` 被旧版读取 | 旧版 `recoverSettings` 忽略未知字段 `vaultLibrary`，其余设置正常 |
| 降级回旧版应用 | 库清单丢失（仅元数据），`.vault` 文件与凭据不受影响 |
| 库文件被移动 | 条目保留，打开时返回 `E_FILE_NOT_FOUND`，用户可重新选择或移除 |

---

## 7. 不涉及的数据结构变更

以下**全部不变**：

- `.vault` 容器字节布局与 header schema。
- `VaultPayload` 与 `schemaVersion = 5`。
- `src/shared/migrations/` 下的全部迁移函数。
- 桥接协议 `protocolVersion = 1` 与全部消息 schema。
- 扩展 manifest 与权限。

---

## 8. 回滚

本增量不改变任何持久化格式（`.vault` 不变，`settings.json` 为向后兼容扩展），因此：

- **代码回滚**：直接回退到上一版本即可，无需数据迁移。
- **数据回滚**：`vaultLibrary` 字段被旧版忽略，不影响旧版运行。
- 唯一不可逆项：用户在库清单中设置的别名在降级后不可见（但字段仍保留在 `settings.json` 中，升级后恢复）。
