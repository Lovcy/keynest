# 多密码管理器数据导入 · 需求文档

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **文档状态**：需求已确认，待写技术设计与 OpenSpec change
- **上游依据**：`REQUIREMENTS.md` v0.2、`TECHNICAL_DESIGN.md` D18 与文末「v0.2 需求修订」、`AGENTS.md`
- **对应 OpenSpec change**：待创建（`add-multi-manager-import`）

---

## 1. 背景

当前 KeyNest 的第三方明文导入只支持 Chrome / Edge / Firefox 导出的固定格式 CSV。用户从 Bitwarden、1Password、LastPass、KeePass/KeePassXC 迁移过来时，只能先手动导出为浏览器格式或逐条重建，迁移成本极高。

本增量在**不改变加密核心、容器格式与数据模型**的前提下，把第三方导入扩展到上述四类主流密码管理器，统一走「CSV 导出 → 解析 → 预览 → 冲突处理 → 合并落盘」链路。

---

## 2. 现状（实测，非文档转述）

| 维度 | 实测结论 | 证据 |
| --- | --- | --- |
| 词法解析 | RFC 4180 子集：引号包裹、内嵌逗号/换行、`""` 转义、UTF-8 BOM、CRLF/LF；逐行保留行号，单行失败不中止 | `src/shared/import/csv.ts` |
| 列名映射 | 硬编码别名表：`url / username / password / name\|title / note\|notes` | `src/shared/import/external-import.ts:52` |
| 必填列 | `url`、`username`、`password` 缺任一时整体判为不支持的格式 | `external-import.ts:134` |
| 来源判定 | 只靠「三列是否同时存在」，无法区分来源 | 同上 |
| 字段落点 | 名称、网址、用户名、密码、备注；**类型一律 `website`**，文件夹列显式忽略 | `external-import.ts:186` |
| 主进程 | 路径须来自对话框授权且扩展名为 `.csv`；16 MiB / 20000 行上限；不写临时文件 | `src/main/services/transfer.ts:143` |
| 解析后处理 | 结果转成 `VaultPayload`，交给既有 `detectImportConflicts` / `mergePayload` | `src/renderer/src/components/transfer/ImportPanel.tsx` |
| 合并能力 | `mergePayload` 已完整处理 tags、typeFields、favorite、passwordHistory 的合并 | `src/shared/merge.ts` |
| 界面 | 来源单选（`.vault` / 外部 CSV）、预览、冲突逐项处理、导入前备份 | `ImportPanel.tsx` |
| 错误码 | 已有 9 个 `E_IMPORT_*`；`E_IMPORT_UNSUPPORTED_FORMAT` 文案写死为浏览器 CSV | `src/shared/error-codes.ts:62` |
| 运行时能力 | Electron 45 内置 Node **24.24.0**，`node:crypto.argon2` 存在；系统 Node v22.23.2 无 | 实测 `npx electron` |

---

## 3. 目标

1. 支持从 **Bitwarden、1Password、LastPass、KeePass/KeePassXC** 导出的 CSV 迁移数据，与既有 Chrome / Edge / Firefox 并列。
2. 复用既有解析、冲突处理与合并链路，**不新增 IPC 通道、不改 `.vault` 容器格式、不改 payload `schemaVersion`**。
3. 解析失败的行逐条报告，不因个别行失败而丢失整批数据。
4. 明文导入的安全边界与既有 CSV 导入完全一致：不写临时文件、不联网、不落日志。
5. 数据丢失必须显式披露，不得静默丢弃用户数据而不告知。

---

## 4. 术语

| 术语 | 定义 |
| --- | --- |
| 来源（source） | 导出该 CSV 的密码管理器标识，如 `bitwarden`、`onepassword`。 |
| 列映射（column mapping） | 把某个来源的列名映射到 KeyNest 字段的规则。 |
| 分组列 | 导出文件中表示文件夹、集合或分组的列，如 Bitwarden 的 `folder`。 |
| 整批导入 | 一次解析、一次预览、一次落盘；不提供逐条勾选（见 §8）。 |
| 原生格式 | 各管理器自身的加密数据库格式（`.kdbx`、`.1pux`）或私有 JSON。 |

---

## 5. 功能需求

### FR-MI-001 来源识别

系统 SHALL 在解析前按**表头特征**识别来源，并在预览中显示识别结果。识别失败时 SHALL 允许用户手动指定来源，不得因无法自动识别而直接拒绝导入。

系统 SHALL 在以下情形判定为「无法识别」并提示用户选择来源：表头缺少任一来源的必填列组合，或表头同时匹配多个来源。

#### Scenario: 识别 Bitwarden 导出

- **WHEN** 表头包含 `login_uri`、`login_username`、`login_password`
- **THEN** 系统识别来源为 `bitwarden`，并在预览中显示该来源名称

#### Scenario: 识别 LastPass 导出

- **WHEN** 表头包含 `url`、`username`、`password`、`extra`、`grouping`
- **THEN** 系统识别来源为 `lastpass`

#### Scenario: 识别 KeePass/KeePassXC 导出

- **WHEN** 表头包含 `Account`、`Login Name`、`Password`、`Web Site`
- **THEN** 系统识别来源为 `keepass`

#### Scenario: 无法识别时手选来源

- **WHEN** 表头不匹配任何已知来源特征
- **THEN** 系统提示无法识别来源并允许用户手动选择，选择后才继续解析

#### Scenario: 识别结果可被覆盖

- **WHEN** 自动识别出某个来源，但用户手动改选另一个来源
- **THEN** 系统按用户选择的来源应用列映射

### FR-MI-002 列名映射

系统 SHALL 为每个受支持来源维护独立的列名映射规则。列名匹配 SHALL 忽略大小写、首尾空白与 UTF-8 BOM。未知列 SHALL 被忽略。某来源的必填列缺失时 SHALL 判定为不支持的格式并返回固定错误，SHALL NOT 产生任何凭据。

| 来源 | 名称 | 网址 | 用户名 | 密码 | 备注 | 分组 | 收藏 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Chrome / Edge | `name` | `url` | `username` | `password` | `note` | — | — |
| Firefox | （无） | `url` | `username` | `password` | — | — | — |
| Bitwarden | `name` | `login_uri` | `login_username` | `login_password` | `notes` | `folder` | `favorite` |
| 1Password | `Title` | `Url` | `Username` | `Password` | `Notes` | `Tags` | — |
| LastPass | `name` | `url` | `username` | `password` | `extra` | `grouping` | `fav` |
| KeePass / KeePassXC | `Account` | `Web Site` | `Login Name` | `Password` | `Comments` | `Group` | — |

> **待办**：上表列名据公开资料整理，**必须用各来源的真实导出样本核对后才能定稿**（见 `TEST_PLAN.md` §2.1）。样本未到位前，映射规则按「数据驱动、可增删条目」实现，不写死在控制流里。

#### Scenario: 按来源应用映射

- **WHEN** 用户选择来源为 `bitwarden`
- **THEN** 系统按 `login_uri`、`login_username`、`login_password` 取网址、用户名与密码

#### Scenario: 列名大小写与空白

- **WHEN** 表头为 ` LOGIN_URI ` 或带 BOM
- **THEN** 系统按规范化后的列名匹配成功

#### Scenario: 缺少必填列

- **WHEN** 某来源的必填列在表头中缺失
- **THEN** 系统返回 `E_IMPORT_UNSUPPORTED_FORMAT`，不产生凭据

#### Scenario: 未知列被忽略

- **WHEN** 文件包含映射规则之外的列
- **THEN** 该列被忽略，不产生字段、标签或错误

### FR-MI-003 分组列映射为标签

系统 SHALL 把来源的分组列映射为 KeyNest 标签。标签 SHALL 按名称去重复用，同一批次内同名分组 SHALL 只产生一个标签。空值或纯空白 SHALL 被忽略。

系统 SHALL NOT 拆分嵌套路径（如 LastPass 的 `a/b`、KeePass 的 `a/b/c`），SHALL 按原始字符串保留为单个标签名。

#### Scenario: 分组映射为标签

- **WHEN** Bitwarden 导出中某行的 `folder` 为 `工作`
- **THEN** 该凭据带上名为 `工作` 的标签

#### Scenario: 同名分组复用

- **WHEN** 多条记录属于同一分组
- **THEN** 只产生一个标签，多条记录共用其 `tagId`

#### Scenario: 嵌套分组不拆分

- **WHEN** LastPass 的 `grouping` 为 `工作/研发`
- **THEN** 系统产生名为 `工作/研发` 的单个标签，不拆成两个

#### Scenario: 空分组不产生标签

- **WHEN** 某行分组列为空或纯空白
- **THEN** 该凭据不带标签

### FR-MI-004 收藏映射

系统 SHALL 把 Bitwarden 的 `favorite` 与 LastPass 的 `fav` 映射为凭据的 `favorite` 字段。真值判定 SHALL 只接受 `1`、`true`（忽略大小写）三种写法中的前两种，其余值按 `false` 处理。

1Password 导出中的归档类列语义与收藏不同，SHALL 被忽略。

#### Scenario: 收藏为真

- **WHEN** Bitwarden 某行 `favorite` 为 `1`
- **THEN** 该凭据 `favorite` 为 `true`

#### Scenario: 收藏为假

- **WHEN** LastPass 某行 `fav` 为空或 `0`
- **THEN** 该凭据 `favorite` 为 `false`

### FR-MI-005 凭据类型固定为 website

系统 SHALL 把所有来源的凭据类型一律设为 `website`，SHALL NOT 依据 `type` 列、密码内容或网址猜测银行卡、PIN 等其他类型。

#### Scenario: Bitwarden 的 card 行

- **WHEN** Bitwarden 导出中某行 `type` 为 `card`
- **THEN** 该记录以 `website` 类型导入，只保留名称与备注

#### Scenario: 不猜测类型

- **WHEN** 某行密码形如银行卡号
- **THEN** 该凭据类型仍为 `website`

### FR-MI-006 数据丢失披露

对于被丢弃的字段，系统 SHALL 在导入对话框中给出**常驻且来源相关**的说明，SHALL NOT 静默丢弃。至少覆盖：

| 来源 | 被丢弃的内容 |
| --- | --- |
| Bitwarden | `type` 为 card / identity 的记录专用字段；TOTP；自定义字段 |
| 1Password | TOTP；自定义字段；归档标记 |
| LastPass | TOTP |
| KeePass | 除映射表以外的全部字段 |

#### Scenario: 展示披露说明

- **WHEN** 用户选择来源为 `bitwarden`
- **THEN** 界面显示「card 与 identity 记录的专用字段、TOTP 与自定义字段不会被导入」

### FR-MI-007 逐行失败报告

系统 SHALL 逐行解析，单行失败 SHALL NOT 中止整批导入。失败行 SHALL 记录行号与固定原因，SHALL NOT 记录该行的任何字段值。

#### Scenario: 部分行失败

- **WHEN** 文件中部分行字段数量与表头不符
- **THEN** 系统解析成功其余行，并在预览中列出失败行号与固定原因

#### Scenario: 全部行失败

- **WHEN** 所有数据行都解析失败
- **THEN** 系统返回 `E_IMPORT_EMPTY`，并保留失败行清单供用户查看

### FR-MI-008 资源上限

系统 SHALL 沿用既有上限：文件 16 MiB、数据行 20000 行。超限 SHALL 返回固定错误，SHALL NOT 进入预览，SHALL NOT 修改当前密码库。

### FR-MI-009 预览与冲突处理

解析成功后系统 SHALL 复用既有预览与冲突处理链路：展示凭据数、账号项数、冲突数与失败行；冲突 SHALL 支持「保留当前」「使用导入」「两者都保留」，默认「保留当前」。预览 SHALL NOT 展示密码、PIN、卡号、完整用户名或备注全文。

### FR-MI-010 导入前备份

应用导入前系统 SHALL 复用既有链路创建当前密码库的 `pre-import` 备份并保留最近 3 份。备份创建失败 SHALL 中止导入并保持当前数据不变。

### FR-MI-011 错误码与文案

系统 SHALL 复用既有 `E_IMPORT_*` 错误码。`E_IMPORT_UNSUPPORTED_FORMAT` 的文案 SHALL 更新为不再写死浏览器来源，并提示原生格式需先导出为 CSV。受支持来源的完整清单 SHALL 在导入对话框的格式说明中列出。

> 文案不逐个列举来源名：既有安全断言要求错误文案不得包含 `password` 子串，而其中一个来源的品牌名命中该断言。来源清单放在界面说明中，不影响用户获知。

### FR-MI-012 原生格式明确拒绝

用户选择 `.kdbx`、`.1pux` 或非 CSV 文件时，系统 SHALL 返回 `E_IMPORT_UNSUPPORTED_FORMAT` 并提示需先在原管理器中导出为 CSV。系统 SHALL NOT 尝试解析原生加密格式。

#### Scenario: 选择 .kdbx

- **WHEN** 用户选择 KeePass 原生 `.kdbx` 文件
- **THEN** 系统返回固定「不支持的导入格式」错误，并提示先导出为 CSV

---

## 6. 安全需求

- 明文 CSV 导入是 `AGENTS.md` §1 已确认的例外；本增量只是**扩大来源范围**，不改变例外性质。新增来源已经用户于 2026-12-28 确认。
- 解析 SHALL NOT 写入任何临时文件，SHALL NOT 发起网络请求，SHALL NOT 把文件内容、字段值或行内容写入日志、错误信息或崩溃报告。
- 解析结果 SHALL 仅存在于内存，导入对话框关闭后丢弃。
- 文件路径 SHALL 只来自系统文件对话框授权，SHALL 校验扩展名为 `.csv`。
- 预览与失败清单 SHALL NOT 展示密码、PIN、卡号、完整用户名或备注全文。
- 导入落盘 SHALL 复用既有原子写入链路，不得绕过。

---

## 7. 验收标准

- [ ] 六种来源的 CSV 均可正确解析并导入。
- [ ] 来源可自动识别；识别失败时可手动指定。
- [ ] 列名大小写、首尾空白与 BOM 不影响匹配。
- [ ] 分组列映射为标签，同名分组只产生一个标签。
- [ ] Bitwarden `favorite` 与 LastPass `fav` 正确映射为收藏。
- [ ] 所有凭据类型均为 `website`。
- [ ] 被丢弃的字段在界面有常驻披露说明。
- [ ] 失败行逐条列出，且不含任何字段值。
- [ ] 16 MiB / 20000 行上限生效。
- [ ] 导入前自动创建 `pre-import` 备份，失败则中止导入。
- [ ] 选择 `.kdbx`、`.1pux` 或非 CSV 文件时给出明确错误。
- [ ] 解析过程不产生临时文件、不联网、日志无明文。
- [ ] 既有 Chrome / Edge / Firefox 导入行为无回归。
- [ ] 既有 `.vault` 加密导入导出无回归。
- [ ] `npm run verify` 全部通过。

---

## 8. 不在范围内

- **选择性导入与差异对比**：`REQUIREMENTS.md` FR-022 第 3 条、FR-023 第 4 条标注的「第二阶段」能力，经用户于 2026-12-28 确认不属于本次范围。
- 原生加密格式：`.kdbx`（KeePass）、`.1pux`（1Password）、Bitwarden 私有 JSON。需要时另开增量确认。
- TOTP 密钥、自定义字段、附件、SSH 密钥的导入。
- 多网址、多账号项在 CSV 中的归并规则（待真实样本确认后再定）。
- 修改 `.vault` 容器格式或 payload `schemaVersion`。
- 新增 IPC 通道。
- 系统托盘（第三阶段）与浏览器智能填充（第四阶段）。
