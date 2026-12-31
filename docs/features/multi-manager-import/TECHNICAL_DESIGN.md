# 多密码管理器数据导入 · 技术设计

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **上游依据**：`docs/features/multi-manager-import/REQUIREMENTS.md`、`AGENTS.md`、`TECHNICAL_DESIGN.md`
- **对应 OpenSpec change**：待创建（`add-multi-manager-import`）

---

## 1. 核心决策

### D-MI-1 映射规则数据驱动，不按来源写控制流分支

每个来源的列映射、必填列、特征列、分组列、收藏列、丢弃字段说明，全部放在**一张规则表**里。解析器只做「取表 → 查列 → 取值」，新增来源只加表项，不改控制流。

**备选**：为每个来源写独立解析函数。否决——六种来源的差异只在列名，逻辑完全同构，分支化会让「新增来源」变成一次代码改动而不是配置改动。

### D-MI-2 来源识别是纯函数，位于 `src/shared/`

识别算法只做表头字符串匹配，不读文件、不联网，天然属于 `src/shared/`。识别结果与「是否唯一匹配」一起返回，渲染进程据此决定是否要求用户手选。

### D-MI-3 解析结果仍然是 `VaultPayload`

`buildExternalImportPayload` 的签名与返回类型不变，只是内部多生成 `tags` 并给凭据填 `tagIds`、`favorite`。下游的 `detectImportConflicts` / `mergePayload` / 导入前备份 / 原子保存**完全不动**。

### D-MI-4 不新增 IPC 通道

复用 `vault:parse-external-import`。`ExternalImportResult` 增加 `source` 字段，`ParseExternalImportInput` 增加可选 `source` 字段（用户手选时传入）。属于既有通道的入参/出参扩展，**不需要走「新增 IPC 通道同步 5 处」流程**，但仍需同步 IPC 类型与契约测试。

### D-MI-5 分组映射为标签，在 payload 构建阶段完成

标签在 `buildExternalImportPayload` 内按名称去重生成，`tagId` 用注入的 `newId()` 生成。去重键为标签名原文（区分大小写），与 `mergePayload` 的 `mergeTags` 行为保持一致。

### D-MI-6 原生格式在扩展名校验阶段直接拒绝

`.kdbx`、`.1pux`、`.json` 等扩展名在 `parseExternalImportFile` 的既有扩展名检查处就被拒绝，返回 `E_IMPORT_UNSUPPORTED_FORMAT`，不进入读取与解析。

---

## 2. 来源识别算法

```
identifySource(header: string[]): { source: ImportSource | null; ambiguous: boolean }
```

1. 规范化表头：去 BOM、去首尾空白、转小写。
2. 对每个来源规则，检查其 `requiredColumns` 是否全部存在。
3. 全部存在的来源构成候选集。
4. 候选集为空 → `{ source: null, ambiguous: false }`。
5. 候选集只有一个 → 返回该来源。
6. 候选集多于一个 → 取 `signatureColumns` 命中数最多者；仍并列 → `{ source: null, ambiguous: true }`。

**为什么需要 `signatureColumns`**：LastPass 的 `url/username/password` 与浏览器 CSV 完全重叠，只有 `extra`/`grouping` 能区分。把区分性列放进 `signatureColumns`，命中数多的胜出。

**为什么不直接「第一个匹配」**：规则表顺序会变成隐式优先级，改表就可能改变识别结果。

#### 识别示例

| 表头 | 候选 | 结果 |
| --- | --- | --- |
| `name,url,username,password,note` | Chrome/Edge、Firefox（Firefox 必填不含 name，仍匹配） | 按 signature 命中数判定 |
| `url,username,password,extra,name,grouping,fav` | LastPass、Firefox | LastPass（`extra`/`grouping` 命中） |
| `Account,Login Name,Password,Web Site,Comments` | KeePass | KeePass |
| `foo,bar` | 无 | 无法识别，要求手选 |

---

## 3. 规则表结构

```ts
export interface ImportSourceRule {
  source: ImportSource
  label: string
  /** 全部存在才视为该来源的候选。 */
  requiredColumns: readonly string[]
  /** 用于在多个候选中消歧的区分性列。 */
  signatureColumns: readonly string[]
  columns: {
    name?: readonly string[]
    url: readonly string[]
    username: readonly string[]
    password: readonly string[]
    notes?: readonly string[]
    group?: readonly string[]
    favorite?: readonly string[]
  }
  /** 被丢弃字段的用户可见说明，用于 FR-MI-006 的常驻披露。 */
  droppedFieldsNote: string
}
```

规则表是 `readonly ImportSourceRule[]` 常量，放在 `src/shared/import/source-rules.ts`（新增文件）。

`ImportSource` 联合类型：`'chrome' | 'firefox' | 'bitwarden' | 'onepassword' | 'lastpass' | 'keepass'`。

**注意**：Chrome 与 Edge 共用 `chrome` 规则（列名一致）。

---

## 4. 数据结构变更

### 4.1 `ExternalImportRow` 扩展

```ts
export interface ExternalImportRow {
  name: string
  url: string
  username: string
  password: string
  notes: string
  /** 新增：该行的分组名（可能为空字符串）。 */
  group: string
  /** 新增：该行的收藏标记。 */
  favorite: boolean
}
```

### 4.2 `ExternalImportResult` 扩展

```ts
export interface ExternalImportResult {
  payload: VaultPayload
  stats: ImportStats
  failures: ExternalImportFailureInfo[]
  failedRows: number
  /** 新增：实际生效的来源。 */
  source: ImportSource
  /** 新增：自动识别结果与用户选择是否不同。 */
  sourceOverridden: boolean
}
```

### 4.3 `ParseExternalImportInput` 扩展

```ts
export interface ParseExternalImportInput {
  path: string
  /** 新增：用户手选的来源；缺省时按表头自动识别。 */
  source?: ImportSource
}
```

`ExternalImportFailureInfo`、`ImportStats` 不变。

---

## 5. 与既有代码的接缝

| 既有位置 | 改动 |
| --- | --- |
| `src/shared/import/csv.ts` | **不动** |
| `src/shared/import/external-import.ts` | 列映射改为查规则表；新增 `identifySource`；`buildExternalImportPayload` 生成 tags 与 favorite |
| `src/shared/import/source-rules.ts` | **新增**，规则表与 `ImportSource` 类型 |
| `src/shared/schemas/transfer.ts` | `parseExternalImportInputSchema` 增加可选 `source` 枚举 |
| `src/shared/types/ipc.ts` | 扩展 `ParseExternalImportInput`、`ExternalImportResult`；导出 `ImportSource` |
| `src/main/services/transfer.ts` | 传入 `source`；扩展名检查拒绝非 `.csv`；返回 `source` 与 `sourceOverridden` |
| `src/shared/error-codes.ts` | 更新 `E_IMPORT_UNSUPPORTED_FORMAT` 文案 |
| `src/renderer/src/components/transfer/ImportPanel.tsx` | 来源选择扩展为「自动识别 + 手选」；展示 `droppedFieldsNote` |
| `src/preload/index.ts` | **不动**（通道名与签名不变，仅入参类型放宽） |

---

## 6. 预计修改文件

### 新增

- `src/shared/import/source-rules.ts`
- `src/test/unit/shared/source-rules.test.ts`
- `src/test/fixtures/import/bitwarden.csv`、`onepassword.csv`、`lastpass.csv`、`keepass.csv`（脱敏样本）

### 修改

- `src/shared/import/external-import.ts`
- `src/shared/schemas/transfer.ts`
- `src/shared/types/ipc.ts`
- `src/shared/error-codes.ts`
- `src/main/services/transfer.ts`
- `src/renderer/src/components/transfer/ImportPanel.tsx`
- `src/test/unit/shared/external-import.test.ts`
- `src/test/unit/main/transfer.test.ts`
- `src/test/unit/main/transfer-handlers.test.ts`
- `src/test/unit/main/preload.test.ts`
- `src/test/unit/renderer/transfer-import.test.tsx`
- `src/test/unit/framework/ipc-contract.test.ts`
- `src/test/e2e/vault-flow.spec.ts`（新增多来源导入用例）

---

## 7. 兼容性

| 场景 | 行为 |
| --- | --- |
| 既有 Chrome / Edge / Firefox 导出 | 规则表包含原别名，行为不变 |
| 旧版 `settings.json` | 不涉及，本增量不读写设置文件 |
| 旧版 payload | 不涉及，`schemaVersion` 不变 |
| 既有 IPC 调用方 | `source` 为可选入参，不传时按表头自动识别 |
| 既有 E2E 用例 | 不传 `source`，按自动识别走，行为不变 |

---

## 8. 风险与对策

| 编号 | 风险 | 等级 | 对策 |
| --- | --- | --- | --- |
| R1 | 列名清单来自公开资料，与真实导出不符 | 高 | 映射规则数据驱动，核对样本只改表不改码；样本到位前不宣称「已支持」 |
| R2 | 自动识别误判来源，导致整批字段错位 | 中高 | 预览中显著显示识别结果；允许手选覆盖；识别不唯一时要求手选 |
| R3 | 静默丢弃 TOTP / 自定义字段 / card 专用字段 | 中高 | FR-MI-006 常驻披露；验收报告逐项列出丢失字段 |
| R4 | 分组名过长或含非法字符导致标签异常 | 中 | 标签名沿用既有长度约束；超限按既有错误码处理，不静默截断 |
| R5 | 大文件解析占用内存 | 中 | 沿用 16 MiB / 20000 行上限；解析在读取后一次性完成，不流式 |
| R6 | 明文 CSV 被误传或误存 | 中 | 沿用既有安全提示与「不写临时文件、不联网」断言 |
| R7 | 多账号项归并规则未定，导入结果与预期不符 | 中 | 本阶段一账号项一凭据，不自动归并；在验收报告写明 |

---

## 9. 与既有 OpenSpec spec 的关系

| 能力 | 变更类型 | 说明 |
| --- | --- | --- |
| `external-import` | MODIFIED | 来源范围从 3 类扩到 6 类；新增来源识别、标签映射、收藏映射、数据丢失披露 |
| `vault-transfer` | MODIFIED | 第三方导入预览与冲突处理描述同步；明文导入确认条款扩展来源 |
| `credential-management` | 不动 | 凭据模型未变 |
| `vault-session` | 不动 | 会话模型未变 |
| `vault-file` | 不动 | 容器格式未变 |

新增能力：无（全部落在既有 `external-import` 能力内）。
