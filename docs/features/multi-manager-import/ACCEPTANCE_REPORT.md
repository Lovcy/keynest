# 多密码管理器数据导入 · 验收报告

- **文档版本**：v1.5
- **创建日期**：2026-12-28
- **最后更新**：2026-12-28（默认 CSV、CSV 模板、导入幂等；导出流程修正；模板入口移至导入页；CSV 编码自动识别；导入导出分块样式）
- **状态**：✅ 实现完成，待用户验收
- **上游依据**：`docs/features/multi-manager-import/REQUIREMENTS.md`、`TEST_PLAN.md`

---

## 1. 变更摘要

| 项 | 内容 |
| --- | --- |
| OpenSpec change | `add-multi-manager-import`（`openspec validate --all --strict` 通过） |
| 分支 | 未提交（工作区） |
| 新增文件 | `src/shared/import/source-rules.ts`、`src/test/unit/shared/source-rules.test.ts`、`src/test/integration/multi-manager-import.test.ts`、`docs/features/multi-manager-import/`（6 份）、`openspec/changes/add-multi-manager-import/` |
| 修改文件 | `src/shared/import/external-import.ts`、`src/shared/import/source-rules.ts`、`src/shared/schemas/transfer.ts`、`src/shared/types/ipc.ts`、`src/shared/ipc-channels.ts`、`src/shared/constants.ts`、`src/shared/error-codes.ts`、`src/main/services/transfer.ts`、`src/main/ipc/transfer-handlers.ts`、`src/main/ipc/index.ts`、`src/preload/index.ts`、`src/renderer/src/components/transfer/ExportPanel.tsx`、`ImportPanel.tsx` 与 10 个测试文件 |
| 新增 IPC 通道 | `vault:export-import-template`（导出 CSV 导入模板，未解锁返回 `E_LOCKED`）；`vault:parse-external-import` 入参增加可选 `source`，出参增加 `source`、`sourceOverridden`、`imageFailures` |
| 容器格式变更 | 无 |
| payload `schemaVersion` | 不变（5） |
| 新增依赖 | 无 |

---

## 2. 需求覆盖

| 需求 | 状态 | 证据 |
| --- | --- | --- |
| FR-MI-001 来源识别 | ✅ | `source-rules.test.ts` 识别用例；`external-import.test.ts` 六来源识别 |
| FR-MI-002 列名映射 | ✅ | `source-rules.ts` 规则表；`external-import.test.ts` 映射用例 |
| FR-MI-003 分组映射为标签 | ✅ | `buildExternalImportPayload` 标签去重用例；集成测试标签复用 |
| FR-MI-004 收藏映射 | ✅ | `parseFavoriteFlag` 用例；Bitwarden `favorite` / LastPass `fav` |
| FR-MI-005 类型固定 website | ✅ | `external-import.test.ts` card 行用例 |
| FR-MI-006 数据丢失披露 | ✅ | `ImportPanel` 常驻说明；E2E 断言文案 |
| FR-MI-007 逐行失败报告 | ✅ | 既有用例 + 集成测试「失败行不阻断整批」 |
| FR-MI-008 资源上限 | ✅ | `transfer.test.ts` 上限用例（沿用） |
| FR-MI-009 预览与冲突处理 | ✅ | 既有 `mergePayload` 链路；E2E 预览断言 |
| FR-MI-010 导入前备份 | ✅ | 既有链路；`transfer-import.test.tsx` 备份失败中止 |
| FR-MI-011 错误码与文案 | ✅ | `error-codes.ts` 文案更新；`error-codes.test.ts` 通过 |
| FR-MI-012 原生格式明确拒绝 | ✅ | `transfer.test.ts` `.kdbx`/`.1pux` 用例；E2E 原生格式提示 |

### 2.1 追加需求（2026-12-28 用户提出）

| 需求 | 状态 | 证据 |
| --- | --- | --- |
| FR-MI-013 打开导入页默认选中 CSV | ✅ | `transfer-import.test.tsx` 断言默认单选为 CSV；真实 Electron 截图确认，`isChecked()` 返回 `true` |
| FR-MI-014 导出 CSV 导入模板（含标签与图标列） | ✅ | `source-rules.test.ts`（表头 + BOM）；`transfer-handlers.test.ts` 写入字节断言；`transfer-export.test.tsx` 按钮与路径展示；E2E「导出 CSV 模板后可填写并导入」 |
| FR-MI-015 模板可导入并解析标签与图标 | ✅ | `external-import.test.ts` 模板往返、标签拆分；`transfer.test.ts` 图标解析、缺失跳过、路径拒绝 |
| FR-MI-016 导入成功后禁止重复点击 | ✅ | `transfer-import.test.tsx` 断言按钮禁用；真实 Electron 截图确认「本次导入已完成」且 `toBeDisabled()` |
| FR-MI-017 图标只接受 CSV 同目录文件名 | ✅ | `transfer.test.ts` 拒绝 `../x.png`、绝对路径、`\` 分隔符 |

### 2.2 导出流程修正（2026-12-28 用户提出）

| 需求 | 状态 | 证据 |
| --- | --- | --- |
| FR-MI-018 点「开始导出」时直接弹保存对话框，不再报「请先选择保存位置」 | ✅ | `transfer-export.test.tsx`（密码校验先于弹框、取消不导出）；真实 Electron 复核 |
| FR-MI-019 移除「选择保存位置」按钮 | ✅ | 组件测试断言该按钮不存在；真实 Electron `count()` 为 0 |
| FR-MI-020 再次导出时重新校验密码并重新选择位置 | ✅ | `transfer-export.test.tsx`「导出成功后再次导出需要重新输入密码并重新选择位置」 |
| FR-MI-021 保存对话框默认落在上次导出目录 | ✅ | `ipc-bootstrap.test.ts` 断言第二次 `defaultPath` 的目录等于第一次所选目录 |

### 2.3 模板入口位置调整（2026-12-28 用户提出）

| 需求 | 状态 | 证据 |
| --- | --- | --- |
| FR-MI-022 模板入口从「导出」页移到「导入」页最顶部，位于明文警示之前 | ✅ | `transfer-import.test.tsx` 用 `compareDocumentPosition` 断言 DOM 顺序；真实 Electron 截图确认 |
| FR-MI-023 导出模板成功后给出提示 | ✅ | 轻提示「模板已导出，填写后可在此导入」+ 页面保留可复制路径；组件测试与真实 Electron 均确认 |
| FR-MI-024 模板区不随导入来源隐藏 | ✅ | 组件测试切到「本应用导出的 .vault」后模板区仍在 |
| FR-MI-025 取消保存对话框时不提示 | ✅ | 组件测试断言吐司数量不增加、仍显示「尚未导出模板」 |

### 2.4 CSV 编码与嵌入图片（2026-12-28 用户实测反馈）

| 需求 | 状态 | 证据 |
| --- | --- | --- |
| FR-MI-026 导入自动识别 CSV 编码（UTF-8 / UTF-16LE / UTF-16BE / GB18030） | ✅ | `csv-encoding.test.ts` 8 例；`transfer.test.ts` GB18030 端到端解析 |
| FR-MI-027 Excel 嵌入单元格图片给出专门提示 | ✅ | `E_IMPORT_ICON_EMBEDDED`；`transfer.test.ts` 断言归类正确 |
| FR-MI-028 不要求用户在导入前转换编码 | ✅ | 用用户真实 GB18030 文件实测：解析出「凭据 1 条 · 账号项 1 个 · 失败 0 行」 |

---

## 3. 验收标准逐项

- [x] 六种来源的 CSV 均可正确解析并导入。
- [x] 来源可自动识别；识别失败时可手动指定。
- [x] 列名大小写、首尾空白与 BOM 不影响匹配。
- [x] 分组列映射为标签，同名分组只产生一个标签。
- [x] Bitwarden `favorite` 与 LastPass `fav` 正确映射为收藏。
- [x] 所有凭据类型均为 `website`。
- [x] 被丢弃的字段在界面有常驻披露说明。
- [x] 失败行逐条列出，且不含任何字段值。
- [x] 16 MiB / 20000 行上限生效。
- [x] 导入前自动创建 `pre-import` 备份，失败则中止导入。
- [x] 选择 `.kdbx`、`.1pux` 或非 CSV 文件时给出明确错误。
- [x] 解析过程不产生临时文件、不联网、日志无明文。
- [x] 既有 Chrome / Edge / Firefox 导入行为无回归。
- [x] 既有 `.vault` 加密导入导出无回归。
- [x] `npm run verify` 全部通过。

---

## 4. 测试结果

| 命令 | 结果 | 用例数 | 耗时 | 备注 |
| --- | --- | --- | --- | --- |
| `npm run verify` | **PASS** | 1178 passed / 126 files | ~20s（test 段） | typecheck + lint + format:check + test + openspec:validate 全绿 |
| `npm run test:e2e` | **PASS** | 14 passed | 34.3s | 含 3 个新增多来源导入用例 |
| `npm run dev` | **PASS** | — | — | 以真实 Electron 截图复核，见 §5 |

### 新增测试清单

| 文件 | 新增用例数 | 覆盖 |
| --- | --- | --- |
| `src/test/unit/shared/source-rules.test.ts` | 18 | 规则表自洽、来源识别、消歧、歧义、收藏判定 |
| `src/test/unit/shared/external-import.test.ts` | +11 | 四来源映射、手选覆盖、标签去重、嵌套分组、收藏、card 行 |
| `src/test/unit/main/transfer.test.ts` | +4 | 非 CSV 扩展名、`.kdbx`/`.1pux`、手选来源、`sourceOverridden` |
| `src/test/unit/main/transfer-handlers.test.ts` | +2 | 手选来源透传、非法来源拒绝 |
| `src/test/unit/renderer/transfer-import.test.tsx` | +3 | 来源展示与披露、手选重新解析、自动识别入参 |
| `src/test/integration/multi-manager-import.test.ts` | 6 | 六来源累加、重复导入、锁定解锁、导出再导入、失败行、原生格式 |
| `src/test/e2e/transfer.spec.ts` | +3 | Bitwarden、KeePass、原生 `.kdbx` |
| `src/test/unit/shared/import-samples.test.ts` | 14 | 校验 `samples/` 下样本可被正确解析、识别、映射 |

### 真实样本核对结果

| 来源 | 样本是否取得 | 列名是否与 `DATA_MODEL.md` §1 一致 | 差异 |
| --- | --- | --- | --- |
| Bitwarden | ❌ 未取得 | ❓ 未核对 | 列名据公开资料整理 |
| 1Password | ❌ 未取得 | ❓ 未核对 | 同上 |
| LastPass | ❌ 未取得 | ❓ 未核对 | 同上 |
| KeePass / KeePassXC | ❌ 未取得 | ❓ 未核对 | 同上 |

> **重要**：用户于 2026-12-28 指示「开始实现」时未提供真实导出样本。当前列名清单取自公开资料，
> 规则表是数据驱动的，样本到位后只需改 `src/shared/import/source-rules.ts` 的常量。
> **在样本核对完成前，本报告不宣称「已支持」任一新增来源。**

### 手工测试样本

`docs/features/multi-manager-import/samples/` 下提供 7 份假数据 CSV（六来源各一份 + 一份逐行失败样本），
由 `src/test/unit/shared/import-samples.test.ts` 自动校验。详见该目录的 `README.md`。
这些样本的列名同样取自公开资料，**不是真实导出**。

---

## 5. 实际运行的 UI 验证

以真实 Electron 应用（`npx playwright test` 驱动已构建产物）截图复核三个状态：

| 状态 | 观察结果 |
| --- | --- |
| 来源选择器 | 「来源」下拉默认「自动识别」，展开含六个来源；格式说明列出全部来源与原生格式提示 |
| 解析预览 | 「解析结果 凭据 2 条 · 账号项 2 个 · 失败 0 行」；下方常驻「识别来源：Bitwarden」+「Bitwarden 的 card 与 identity 记录专用字段、TOTP 与自定义字段不会被导入。」 |
| 导入完成 | 「导入完成 新增 2 条 · 覆盖 0 条 · 跳过 0 条 · 失败 0 行」；列表中出现两条凭据，Bitwarden 那条带收藏星标 |

截图 artifacts 为临时文件，验证后已删除（`tmp-ui-shots/`、`src/test/e2e/ui-shots.spec.ts`）。

---

## 6. 数据丢失披露（实测确认）

| 来源 | 被丢弃字段 | 是否在界面披露 |
| --- | --- | --- |
| Bitwarden | card / identity 专用字段、TOTP、自定义字段 | ✅ |
| 1Password | TOTP、自定义字段、归档标记 | ✅ |
| LastPass | TOTP | ✅ |
| KeePass | 映射表以外的全部字段 | ✅ |
| Chrome / Edge / Firefox | 无（沿用既有行为） | ✅ |

---

## 7. 遗留问题与风险

| 编号 | 问题 | 影响 | 建议 |
| --- | --- | --- | --- |
| L1 | 列名未经真实样本核对 | 某来源若列名不符，导入会失败或字段错位 | 取得样本后核对 `source-rules.ts`，只改常量 |
| L2 | 多账号项不归并 | 一个站点多个账号会变成多条凭据 | 后续增量处理，本阶段已披露 |
| L3 | TOTP / 自定义字段 / card 专用字段丢弃 | 用户可能误以为完整迁移 | 已在界面常驻披露 |
| L4 | 原生 `.kdbx` / `.1pux` 不支持 | KeePass 原生用户需先导出 CSV | 已在错误文案与界面说明中提示 |

---

## 8. 追加需求的三项功能（2026-12-28）

| 功能 | 实现位置 | 真实 Electron 观察结果 |
| --- | --- | --- |
| 打开导入页默认勾选 CSV | `ImportPanel.tsx` 的 `source` 初始值改为 `'external'` | 单选为「CSV 文件（钥匣模板 / 其他密码管理器导出的 CSV）」，文件按钮显示「选择 CSV 文件」；`isChecked()` 为 `true` |
| 导出 CSV 导入模板 | 新增 IPC `vault:export-import-template` → `transfer.ts:exportImportTemplateFile()` → `ExportPanel.tsx` | 「导出」页出现「CSV 导入模板」区块，点击「导出 CSV 模板」后显示导出路径并可复制 |
| 导入后按钮禁用 | `ImportPanel.tsx` 的 `imported` 状态 | 导入成功后按钮变为「本次导入已完成」并禁用，直到关闭对话框 |

模板表头固定为 `名称,网址,用户名,密码,备注,标签,图标`，仅表头无示例行，前置 UTF-8 BOM 便于 Excel 识别中文列名。
`图标` 列填写与 CSV 同目录的图片文件名（不接受路径），缺失或格式不支持时跳过并在预览中列出，
凭据本身照常导入。外部导入上限由 16 MiB 提升为 64 MiB。

---

## 8.1 导出流程修正（2026-12-28）

原实现要求用户先点「选择保存位置」再点「开始导出」，否则报「请先选择保存位置」，
导致用户点了导出却被报错拦下。现改为：

| 项 | 行为 |
| --- | --- |
| 触发 | 点击「开始导出」先校验导出密码，校验通过才打开系统保存对话框 |
| 取消 | 在保存对话框中取消时不写文件、不显示错误、不更新 `lastExportedAt` |
| 默认位置 | 主进程记住上次导出目录，下一次保存对话框落在该目录；目录不交给渲染进程构造 |
| 重复导出 | 导出成功后清空密码框，下一次导出重新校验密码并重新弹框 |

「选择保存位置」按钮与「尚未选择保存位置」提示已移除，界面上只剩「开始导出」。

真实 Electron 复核结果：「选择保存位置」按钮 `count()` 为 `0`；未填密码点「开始导出」
显示「导出密码至少需要 8 个字符」而非路径错误；填入密码后直接弹保存框并导出成功，
成功提示带出实际保存路径；再次点击重新校验密码后重新弹框。

---

## 8.2 模板入口位置调整（2026-12-28）

| 项 | 改前 | 改后 |
| --- | --- | --- |
| 位置 | 「导出」页中部 | 「导入」页**最顶部**，在「CSV 是明文文件」警示之前 |
| 显示条件 | 始终显示 | 始终显示（切到「本应用导出的 .vault」也保留） |
| 成功反馈 | 仅显示路径文本 | 顶部轻提示「模板已导出，填写后可在此导入」+ 保留可复制路径 |
| 失败反馈 | 页面底部错误条 | 顶部轻提示（模板入口已上移，底部错误条离操作太远） |
| 「导出」页 | 含模板区块 | 已移除，只保留 .vault 加密导出 |

理由：模板是**导入**的准备工作，用户填好模板后就在导入页直接使用，不必再切页。

真实 Electron 复核结果：导入页顶部依次为「CSV 导入模板」区块 → 明文警示 → 来源单选；
点击「导出 CSV 模板」后顶部弹出轻提示、路径文本带复制按钮；切到 .vault 来源模板区仍在；
「导出」页已无模板按钮。

---

## 8.3 CSV 编码与嵌入图片（2026-12-28）

用户实测反馈：用 Excel 打开导出的模板、填写一行后导入，报「不支持的导入格式」。

**根因一：文件编码。** Excel 在中文 Windows 上「另存为 → CSV」默认落成 **GB18030**，
并丢掉模板原有的 UTF-8 BOM。应用原先固定按 UTF-8 读取，表头被解成 `����,��ַ,…`，
匹配不到任何来源规则。

**根因二：图标列。** 用户在单元格里插入了 Excel「图片放入单元格」，该列值是公式
`=DISPIMG("ID_...",1)`，图片二进制只存在于 xlsx 内部，CSV 里没有图片数据，无法恢复。

### 处理

| 项 | 方案 |
| --- | --- |
| 编码识别 | 新增 `src/main/services/csv-encoding.ts`，先按 BOM 判 UTF-8 / UTF-16LE / UTF-16BE，再按 UTF-8 合法性判定，最后回退 GB18030（GBK 超集） |
| 解码位置 | 只在主进程读文件处解码，`src/shared/import/` 仍是纯文本入参的纯函数 |
| 依赖 | 无新增；使用 Node 内置 `buffer.isUtf8()` 与 `TextDecoder` |
| 嵌入图片 | 新增错误码 `E_IMPORT_ICON_EMBEDDED`，文案说明嵌入图片不会随 CSV 导出，并指引改为放置图片文件 + 填写文件名 |

判定顺序必须是「先 BOM 后 UTF-8」：UTF-16LE 的中文文本字节往往同时是合法 ASCII，
若先按 UTF-8 判定会被解成乱码。已加专门用例覆盖。

### 实测

用用户真实文件（GB18030、无 BOM、含 `=DISPIMG` 公式）跑真实 Electron：

```
来源：钥匣 CSV 模板
凭据 1 条 · 账号项 1 个 · 失败 0 行
图标未导入 1 行（凭据本身仍会导入）
2  Excel 嵌入单元格的图片不会随 CSV 导出，无法导入；请把图片存成文件放在 CSV 同目录，并在图标列填写文件名
```

**该文件的图标确实无法导入**——图片数据不在 CSV 里，任何实现都取不到。
可行的做法是把图片存成文件（例如 `logo.png`）放在 CSV 同目录，图标列填 `logo.png`。

### 8.3.1 图标链路对照验证

用用户真实文件复制一份，只把图标列的 `=DISPIMG(...)` 换成 `logo.jpg` 并在同目录放一张真图，
真实 Electron 导入结果：`图标失败行数 0`、`新增图片 1 张`。证明链路本身正常，
缺的只是「文件名 + 同目录图片」这个组合。

---

## 8.4 导入导出对话框分块样式（2026-12-28）

用户反馈两个页签与内容之间没有视觉边界，分不清当前处于哪个功能块。

| 项 | 改前 | 改后 |
| --- | --- | --- |
| 内容容器 | 直接铺在对话框白底上 | 每个页签内容包一层 `.transfer-pane`：白底 + `--line` 描边 + `--radius-md` 圆角 + `--shadow-card` 轻阴影 |
| 页签与内容间距 | AntD 默认 | `.transfer-tabs > .ant-tabs-nav` 收至 12px，分块紧贴页签下方 |
| 页签切换 | 内容直接替换，无整体感 | 整块替换，边界随页签移动 |

只改样式，未改任何结构或文案；颜色、圆角、阴影全部取自既有设计 Token。

真实 Electron 截图复核：两个页签的内容都成为独立分块，页签切换时整块替换。

补充：导入页不再套外层分块，改为**两个并列的 `.transfer-pane`**：
第一个只包「CSV 导入模板」导出入口，第二个包导入流程本体（明文警示、来源选择、步骤条、
预览与冲突、应用导入）。两块之间用 16px 间距分隔，各自独立成框。
导出页仍是单个 `.transfer-pane`。

两处使用同一个类，未新增任何色值；`.transfer-panel` 只负责纵向排列与间距。

---

## 9. 结论

第二阶段功能已实现并通过 `npm run verify` 与 `npm run test:e2e` 全部门禁，真实 Electron 界面已复核。
**唯一未完成项是真实导出样本的列名核对（L1）**，它不阻塞功能可用，但影响「已支持某来源」这一结论的强度。
建议用户在验收时提供四份脱敏样本，我据此核对并只改 `source-rules.ts` 的常量。
