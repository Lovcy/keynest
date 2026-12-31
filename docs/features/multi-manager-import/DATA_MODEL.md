# 多密码管理器数据导入 · 数据模型

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **上游依据**：`docs/features/multi-manager-import/REQUIREMENTS.md`、`TECHNICAL_DESIGN.md`

---

## 1. 列名与落点对照表

规范化规则：去 UTF-8 BOM → 去首尾空白 → 转小写。匹配按此规范化后的列名进行。

| 来源 | 名称 | 网址 | 用户名 | 密码 | 备注 | 分组 | 收藏 | 忽略的列（示例） |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Chrome / Edge | `name` | `url` | `username` | `password` | `note` | — | — | — |
| Firefox | — | `url` | `username` | `password` | — | — | — | `httpRealm`、`formActionOrigin`、`guid`、`timeCreated` |
| Bitwarden | `name` | `login_uri` | `login_username` | `login_password` | `notes` | `folder` | `favorite` | `type`、`fields`、`reprompt`、`login_totp` |
| 1Password | `Title` | `Url` | `Username` | `Password` | `Notes` | `Tags` | — | `OTFAuth`、`Archive` |
| LastPass | `name` | `url` | `username` | `password` | `extra` | `grouping` | `fav` | — |
| KeePass / KeePassXC | `Account` | `Web Site` | `Login Name` | `Password` | `Comments` | `Group` | — | 其余全部 |

> **待样本核对**：上表据公开资料整理。核对后如与真实导出不符，只改 `source-rules.ts` 的常量，不改解析逻辑。

### 1.1 必填列（缺任一即判为不支持的格式）

| 来源 | 必填列 |
| --- | --- |
| Chrome / Edge | `url`、`username`、`password` |
| Firefox | `url`、`username`、`password` |
| Bitwarden | `login_uri`、`login_username`、`login_password` |
| 1Password | `Url`、`Username`、`Password` |
| LastPass | `url`、`username`、`password` |
| KeePass / KeePassXC | `Login Name`、`Password`、`Web Site` |

### 1.2 区分性列（用于多候选消歧）

| 来源 | 区分性列 |
| --- | --- |
| Bitwarden | `login_uri`、`login_username`、`login_password` |
| 1Password | `Title`、`OTFAuth` |
| LastPass | `extra`、`grouping`、`fav` |
| KeePass / KeePassXC | `Account`、`Login Name`、`Web Site` |
| Chrome / Edge | `name`、`note` |
| Firefox | `httpRealm`、`formActionOrigin` |

---

## 2. 标签生成规则

1. 逐行取分组列的值，去首尾空白。
2. 空字符串不产生标签。
3. 同一批次内按**名称原文**去重（区分大小写），复用同一个 `tagId`。
4. `tagId` 由注入的 `newId()` 生成。
5. 不拆分嵌套路径：`工作/研发` 产生单个名为 `工作/研发` 的标签。
6. 标签名长度上限沿用既有 `tag` 约束；超限时按既有错误码处理，**不静默截断**。
7. 生成的标签进入 `payload.tags`，凭据的 `tagIds` 指向它们；下游 `mergePayload` 的 `mergeTags` 负责与当前库的同名标签去重复用。

### 2.1 与既有标签体系的关系

`payload.tags` 是 `Tag[]`（`{ id, name }`），与凭据通过 `tagIds` 关联。本增量不改变该结构，只在导入 payload 构建阶段填充。`mergePayload` 已按名称复用标签，因此同一分组名在多次导入间不会产生重复标签。

---

## 3. 类型定义

### 3.1 `ImportSource`（新增）

```ts
export type ImportSource =
  | 'chrome'
  | 'firefox'
  | 'bitwarden'
  | 'onepassword'
  | 'lastpass'
  | 'keepass'
```

Chrome 与 Edge 共用 `chrome`（列名一致）。

### 3.2 `ImportSourceRule`（新增）

见 `TECHNICAL_DESIGN.md` §3。

### 3.3 `ExternalImportRow`（扩展）

新增 `group: string` 与 `favorite: boolean`。

### 3.4 `ExternalImportResult`（扩展）

新增 `source: ImportSource` 与 `sourceOverridden: boolean`。

### 3.5 `ParseExternalImportInput`（扩展）

新增可选 `source?: ImportSource`。

---

## 4. 错误码变更

| 错误码 | 变更 |
| --- | --- |
| `E_IMPORT_UNSUPPORTED_FORMAT` | **文案更新**：由「请使用 Chrome、Edge 或 Firefox 导出的 CSV」改为列出全部六类来源，并提示原生格式需先导出为 CSV |
| `E_IMPORT_EMPTY` | 不变 |
| `E_IMPORT_FILE_TOO_LARGE` | 不变 |
| `E_IMPORT_TOO_MANY_ROWS` | 不变 |
| `E_IMPORT_READ_FAILED` | 不变 |
| `E_IMPORT_ROW_MALFORMED` | 不变 |
| `E_IMPORT_ROW_FIELDS` | 不变 |
| `E_IMPORT_ROW_MISSING` | 不变 |
| `E_IMPORT_FAILED` | 不变 |
| `E_IMPORT_SAME_VAULT` | 不变（仅 `.vault` 来源使用） |

新增错误码：**无**。来源无法识别不新增错误码，由渲染进程以提示形式要求用户手选。

---

## 5. 不涉及的数据结构变更

- `VaultPayload`、`Credential`、`CredentialItem`、`Tag`、`ImageAsset`、`TrashEntry`：**不变**。
- `VAULT_SCHEMA_VERSION`：保持 `5`。
- `settings.json` / `SETTINGS_VERSION`：本增量不读写设置文件。
- `.vault` 容器格式：不变。
- IPC 通道名：不变（仅入参/出参类型扩展）。

---

## 6. 容量与上限

| 项 | 值 | 来源 |
| --- | --- | --- |
| 文件大小上限 | 16 MiB | `EXTERNAL_IMPORT_MAX_BYTES`（沿用） |
| 数据行上限 | 20000 行 | `EXTERNAL_IMPORT_MAX_ROWS`（沿用） |
| 单库标签数 | 沿用既有约束 | 既有实现 |

---

## 7. 兼容性矩阵

| 输入 | 期望结果 |
| --- | --- |
| Chrome 导出 CSV | 与当前行为一致 |
| Firefox 导出 CSV | 与当前行为一致 |
| Bitwarden CSV | 新增支持 |
| 1Password CSV | 新增支持 |
| LastPass CSV | 新增支持 |
| KeePass / KeePassXC CSV | 新增支持 |
| `.kdbx` / `.1pux` / `.json` | 拒绝，提示先导出为 CSV |
| 无表头或非 CSV 文本 | 拒绝，`E_IMPORT_UNSUPPORTED_FORMAT` |
| 旧版调用方不传 `source` | 按表头自动识别 |

---

## 8. 回滚

- 代码回滚：恢复 `external-import.ts`、`source-rules.ts`、`ImportPanel.tsx` 与 IPC 类型即可，不涉及数据迁移。
- 数据回滚：导入采用合并语义且导入前自动备份，回滚只需从 `pre-import` 备份恢复。
- 无 schema 变更，不存在不可逆的数据升级。
