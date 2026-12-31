# Design

## Context

第三方导入的现有链路是四层：`src/shared/import/csv.ts`（RFC 4180 子集词法解析）→ `src/shared/import/external-import.ts`（硬编码别名表 + 字段规范化）→ `src/main/services/transfer.ts:143`（路径授权、16 MiB / 20000 行上限）→ `src/renderer/src/components/transfer/ImportPanel.tsx`（来源单选、预览、冲突处理、导入前备份）。

关键约束：解析结果最终是 `VaultPayload`，下游 `detectImportConflicts` / `mergePayload` 已完整处理 tags、typeFields、favorite、passwordHistory 的合并（`src/shared/merge.ts`）。因此本变更的接缝在「列映射」与「payload 构建」两处，**不需要动 merge、加密与容器格式**。

约束：`src/shared` 不得引入 Node API；不新增依赖；不新增 IPC 通道；`AGENTS.md` §1 的明文 CSV 例外只覆盖已确认来源。

## Goals / Non-Goals

**Goals:**

- 六种来源共用一条解析链路，差异只体现在一张规则表里。
- 来源识别是纯函数，可在 `src/shared` 内单测。
- 解析结果结构与下游契约保持稳定，新增字段为可选或附加。
- 数据丢失可被用户看见。

**Non-Goals:**

- 不实现 `.kdbx` / `.1pux` / Bitwarden 私有 JSON 解析。
- 不引入 TOTP、自定义字段、附件的数据模型。
- 不做选择性导入与差异对比。
- 不改 `VaultPayload`、`Credential`、`Tag` 的结构与 `VAULT_SCHEMA_VERSION`。

## Decisions

### D1 · 映射规则数据驱动，不按来源写控制流分支

每个来源的必填列、区分性列、字段映射、分组列、收藏列与披露文案，全部放进 `src/shared/import/source-rules.ts` 的 `readonly ImportSourceRule[]` 常量。解析器只做「取表 → 查列 → 取值」。

**备选**：为每个来源写独立解析函数。否决——六种来源逻辑同构，差异只在列名，分支化会让「新增来源」从配置改动变成代码改动，且容易漏测。

**代价**：规则表本身需要单测保证自洽（必填列必须出现在映射中、来源标识唯一）。

### D2 · 来源识别用表头匹配 + 区分性列消歧

`identifySource(header)` 返回 `{ source, ambiguous }`：先取必填列全部存在的来源构成候选集；候选集为空返回 `null`；唯一则返回；多于一个则按区分性列命中数取最大，仍并列则标记 `ambiguous`。

**为什么需要区分性列**：LastPass 的 `url/username/password` 与 Firefox 完全重叠，只有 `extra` / `grouping` / `fav` 能区分。

**备选**：规则表顺序即优先级。否决——表顺序会成为隐式优先级，改表可能悄悄改变识别结果。

**备选**：只让用户手选来源。否决——多数用户不知道自己的导出属于哪一类，手选会把认知负担推给用户。

### D3 · 分组映射为标签在 payload 构建阶段完成

`buildExternalImportPayload` 内按名称原文去重生成 `Tag`，`tagId` 由注入的 `newId()` 生成，凭据填 `tagIds`。去重键为标签名原文（区分大小写），与 `mergePayload` 的 `mergeTags` 语义一致。

**备选**：在解析阶段就生成标签。否决——解析层应保持「行 → 行」的纯粹性，标签属于 payload 组装职责。

**备选**：拆分嵌套路径为多级标签。否决——现有模型只有扁平标签，拆分需要引入层级概念，超出本变更范围。

### D4 · 不新增 IPC 通道，只扩展既有通道的入参/出参

复用 `vault:parse-external-import`。`ParseExternalImportInput` 增加可选 `source`，`ExternalImportResult` 增加 `source` 与 `sourceOverridden`。

**为什么可行**：`AGENTS.md` §2 的「新增 IPC 通道必须同步 5 处」针对的是**新通道**；此处通道名与调用签名不变，只是入参类型放宽、出参增加字段。但仍需同步 IPC 类型定义与契约测试。

**备选**：新增 `vault:identify-import-source` 通道。否决——多一次往返，且识别结果可以直接随解析结果返回。

### D5 · 原生格式在扩展名校验阶段拒绝

`.kdbx`、`.1pux`、`.json` 在 `parseExternalImportFile` 既有的扩展名检查处即被拒绝，不进入读取。

**为什么不是解析失败时拒绝**：二进制文件按 UTF-8 读取会产生乱码，可能绕过表头校验；在读取前拒绝更确定，也避免把二进制内容读进内存。

### D6 · 用户手选来源作为可选入参，而非独立步骤

`ParseExternalImportInput.source` 缺省时自动识别。识别失败或歧义时，渲染进程要求用户选择后**重新调用**同一通道并带上 `source`。

**备选**：先调用识别、再调用解析。否决——两次读文件，且大文件下重复 IO。

## Risks / Trade-offs

| 风险 | 对策 |
| --- | --- |
| 列名清单据公开资料整理，与真实导出不符 | 规则表数据驱动，核对样本只改表不改码；样本到位前不宣称「已支持」 |
| 自动识别误判导致字段错位 | 预览显著显示来源；识别不唯一时要求手选；用户可覆盖 |
| 静默丢弃 TOTP / 自定义字段 / card 专用字段 | 常驻披露说明 + 验收报告逐项列出 |
| 分组名超长或含控制字符 | 沿用既有标签校验；超限报错，不静默截断 |
| 大文件解析占用内存 | 沿用 16 MiB / 20000 行上限，解析一次性完成 |
| 一账号项一凭据，与用户预期不符 | 本阶段不做归并，在验收报告写明 |

## Migration Plan

无数据迁移。`schemaVersion` 不变，不读写 `settings.json`。回滚只需恢复 `external-import.ts`、`source-rules.ts`、`ImportPanel.tsx` 与 IPC 类型；已导入的数据可用导入前备份恢复。

## Open Questions

- 各来源真实导出样本的列名是否与 `DATA_MODEL.md` §1 一致。此项不影响设计结构（规则表可增删），但影响「已支持」的结论，必须在验收前用样本核对。
- 多网址、多账号项在 CSV 中的归并规则。本阶段按「一行一凭据」处理，后续如需归并另开增量。
