# Tasks

## 1. 规则表与类型

- [x] 1.1 新增 `src/shared/import/source-rules.ts`：定义 `ImportSource` 联合类型与 `ImportSourceRule` 接口
- [x] 1.2 在 `source-rules.ts` 中定义六种来源的规则表常量（必填列、区分性列、字段映射、分组列、收藏列、披露文案）
- [x] 1.3 新增 `src/test/unit/shared/source-rules.test.ts`：规则表自洽性（必填列在映射中、来源唯一、区分性列非空、披露文案非空）

## 2. 共享层解析

- [x] 2.1 在 `external-import.ts` 中实现 `identifySource(header)`：候选集 + 区分性列消歧 + 歧义标记
- [x] 2.2 把 `parseExternalImport` 的硬编码别名表替换为按来源查规则表
- [x] 2.3 扩展 `ExternalImportRow`：新增 `group` 与 `favorite` 字段
- [x] 2.4 在 `buildExternalImportPayload` 中按名称去重生成标签并填充 `tagIds`，填充 `favorite`
- [x] 2.5 保留既有行为：名称由 host 推导、空网址合法、类型一律 `website`、逐行失败报告
- [x] 2.6 扩展 `src/test/unit/shared/external-import.test.ts`：六种来源识别、列映射、大小写/BOM、分组标签、收藏、类型、边界值与安全断言

## 3. IPC 契约与主进程

- [x] 3.1 `src/shared/types/ipc.ts`：`ParseExternalImportInput` 增加可选 `source`；`ExternalImportResult` 增加 `source` 与 `sourceOverridden`；导出 `ImportSource`
- [x] 3.2 `src/shared/schemas/transfer.ts`：`parseExternalImportInputSchema` 增加可选 `source` 枚举校验
- [x] 3.3 `src/main/services/transfer.ts`：接收 `source`，非 `.csv` 扩展名直接拒绝，返回 `source` 与 `sourceOverridden`
- [x] 3.4 `src/shared/error-codes.ts`：更新 `E_IMPORT_UNSUPPORTED_FORMAT` 文案（不列举来源名，原因见 REQUIREMENTS FR-MI-011）
- [x] 3.5 扩展 `src/test/unit/main/transfer.test.ts`：非 CSV 扩展名、未授权路径、上限、`.kdbx`/`.1pux`/`.json` 拒绝、手选来源
- [x] 3.6 扩展 `src/test/unit/main/transfer-handlers.test.ts`：`source` 合法枚举透传、非法值拒绝、缺省走自动识别
- [x] 3.7 更新 `src/test/unit/framework/ipc-contract.test.ts` 与 `src/test/unit/main/preload.test.ts` 的类型契约断言

## 4. 渲染进程

- [x] 4.1 `ImportPanel.tsx`：展示识别出的来源名称
- [x] 4.2 `ImportPanel.tsx`：识别失败或歧义时提供来源手选入口，选择后带 `source` 重新解析
- [x] 4.3 `ImportPanel.tsx`：按来源展示常驻的数据丢失披露说明
- [x] 4.4 扩展 `src/test/unit/renderer/transfer-import.test.tsx`：来源展示、手选入口、披露说明、预览不含秘密、失败清单、备份失败中止

## 5. 真实样本核对

> **2026-12-28 用户决定：本阶段不索取真实导出样本，先按公开资料整理的列名交付。**
>
> 原计划的三项工作（取得样本 → 核对列名 → 补脱敏夹具）**未执行**，不计入本阶段完成内容，
> 也不以勾选方式记为已完成。
>
> 已知风险记录在 `docs/features/multi-manager-import/ACCEPTANCE_REPORT.md` 的遗留问题 L1：
> 某来源若真实列名与公开资料不符，导入会失败或字段错位。规则表是数据驱动的，
> 样本到位后只需修改 `src/shared/import/source-rules.ts` 的列名常量，不需要改逻辑或数据结构。
>
> 因此本阶段对这四个来源只声明「解析逻辑与规则表已就位」，**不声明「已用真实样本验证」。**

## 6. 集成与 E2E

- [x] 6.1 新增 `src/test/integration/multi-manager-import.test.ts`：读文件 → 识别 → 映射 → payload 的端到端断言
- [x] 6.2 `src/test/integration/vault-lifecycle.test.ts` 扩展：六来源依次导入、重复导入冲突、导入后锁定解锁、导出再导入
- [x] 6.3 `src/test/e2e/transfer.spec.ts` 扩展：导入 Bitwarden CSV、导入 KeePass CSV、导入非 CSV 文件

## 7. 验证与收口

- [x] 7.1 运行 `npm run verify`，全部通过
- [x] 7.2 运行 `npm run test:e2e`，全部通过（15 passed）
- [x] 7.3 真实 Electron 环境实测：来源展示、CSV 默认选中、模板导出、预览与导入完成态均由 Playwright 启动真实 Electron 验证；逐项冲突处理界面沿用既有组件测试，未做人工点击复核
- [x] 7.4 回归确认：既有 Chrome/Edge/Firefox 导入、`.vault` 加密导入导出、多密码库切换均无回归
      （E2E 15 passed 覆盖三类场景；`transfer.test.ts` 与 `external-import.test.ts` 覆盖列映射与解析）
- [x] 7.5 填写 `docs/features/multi-manager-import/ACCEPTANCE_REPORT.md`
- [x] 7.6 更新 `docs/roadmap/DEVELOPMENT_PROGRESS.md` 的第二阶段进度

## 8. 追加需求（默认 CSV、CSV 模板、导入幂等）

- [x] 8.1 `ImportPanel.tsx`：导入来源默认值改为第三方 CSV，文件选择按钮随之显示「选择 CSV 文件」
- [x] 8.2 `source-rules.ts`：新增 `keynest` 来源规则（必填列 名称/网址，映射 名称/网址/用户名/密码/备注/标签/图标，标签逗号分隔）
- [x] 8.3 `source-rules.ts`：新增 `IMPORT_TEMPLATE_HEADERS` 与 `buildImportTemplateCsv()`（仅表头 + UTF-8 BOM）
- [x] 8.4 `transfer.ts`：新增 `exportImportTemplateFile()` 与 `loadImportIcons()`（按文件名读取 CSV 同目录图标，拒绝含目录部分的取值）
- [x] 8.5 新增 IPC 通道 `vault:export-import-template`，同步通道常量、IPC 类型、preload、主进程 handler 与契约测试 5 处
- [x] 8.6 `error-codes.ts`：新增 `E_IMPORT_ICON_SKIPPED`；`EXTERNAL_IMPORT_MAX_BYTES` 提升到 64 MiB
- [x] 8.7 `ExportPanel.tsx`：新增「CSV 导入模板」区块与导出按钮、导出路径展示
- [x] 8.8 `ImportPanel.tsx`：导入成功后「应用导入」按钮置为禁用并显示「本次导入已完成」，关闭对话框后恢复
- [x] 8.9 单元/组件/集成/E2E 测试覆盖：默认来源、模板表头与 BOM、模板往返导入、标签拆分、图标解析与跳过、图标路径拒绝、按钮禁用
- [x] 8.10 运行 `npm run verify` 与 `npm run test:e2e`，全部通过

## 9. 导出流程修正（点导出直接选位置）

- [x] 9.1 `ExportPanel.tsx`：删除「选择保存位置」按钮与「尚未选择保存位置」提示
- [x] 9.2 `ExportPanel.tsx`：`开始导出` 时先校验密码，再打开系统保存对话框；取消则不写文件、不报错
- [x] 9.3 `ExportPanel.tsx`：导出成功后清空密码，下次导出重新校验并重新弹框
- [x] 9.4 `main/ipc/index.ts`：记住上次导出目录，作为下一次保存对话框的默认位置（目录只在主进程保存）
- [x] 9.5 扩展 `ipc-bootstrap.test.ts`：默认位置落在上次目录、取消返回 `null`
- [x] 9.6 扩展 `transfer-export.test.tsx`：密码校验先于弹框、取消不报错、重复导出重新校验
- [x] 9.7 更新 E2E 与 `docs/USER_MANUAL.md`
- [x] 9.8 运行 `npm run verify` 与 `npm run test:e2e`，全部通过

## 10. 模板入口移到导入页

- [x] 10.1 `ExportPanel.tsx`：移除「CSV 导入模板」区块与 `templatePath` 状态
- [x] 10.2 `ImportPanel.tsx`：在导入页最顶部（明文警示之上）新增「CSV 导入模板」区块，不随导入来源隐藏
- [x] 10.3 `ImportPanel.tsx`：导出成功后用轻提示给出反馈，并在页面上保留可复制的保存路径
- [x] 10.4 导出失败改为轻提示（模板入口已上移，页面底部的错误条离操作太远）
- [x] 10.5 组件测试：模板区块顺序、.vault 来源下仍显示、成功吐司与路径、取消不弹吐司、失败吐司
- [x] 10.6 E2E 改为在导入页导出模板，并断言轻提示文案
- [x] 10.7 同步 `docs/USER_MANUAL.md` 第 11.3 节

## 11. CSV 编码自动识别与嵌入图片提示

> 来源：用户实测用 Excel 打开模板、填写后另存，导入报「不支持的导入格式」。
> 根因是 Excel 在中文 Windows 上另存 CSV 会落成 GB18030 并丢掉 UTF-8 BOM。

- [x] 11.1 新增 `src/main/services/csv-encoding.ts`：`decodeCsvText()` 按 BOM 与 UTF-8 合法性识别 UTF-8 / UTF-16LE / UTF-16BE / GB18030
- [x] 11.2 `transfer.ts`：改为读字节后解码，`byteLength` 传真实文件字节数
- [x] 11.3 新增 `E_IMPORT_ICON_EMBEDDED` 错误码与文案（Excel 嵌入单元格图片无法随 CSV 导出）
- [x] 11.4 `loadImportIcons()`：识别 `=DISPIMG(...)` 公式并单独归类，不再混入「文件缺失」
- [x] 11.5 单元测试：`csv-encoding.test.ts`（8 例）+ `transfer.test.ts`（GB18030 解析、嵌入图片公式）
- [x] 11.6 用用户真实文件实测：解析出「凭据 1 条 · 账号项 1 个 · 失败 0 行」，图标按新文案跳过
- [x] 11.7 运行 `npm run verify` 与 `npm run test:e2e`，全部通过

## 12. 页签内容分块（纯样式）

- [x] 12.1 `TransferDialog.tsx`：两个页签的内容各自包一层 `.transfer-pane`
- [x] 12.2 `global.css`：`.transfer-pane` 用设计 Token 加底板、描边、圆角与轻阴影，页签切换时整块替换
- [x] 12.3 缩短页签导航与内容之间的间距，让分块紧贴在页签下方
- [x] 12.4 真实 Electron 截图复核两个页签的边界效果；`verify` 与 `test:e2e` 全绿
- [x] 12.5 `ImportPanel.tsx`：改为**两个并列的 `.transfer-pane`**——一个只包「CSV 导入模板」
      导出入口，一个包导入流程本体；`TransferDialog.tsx` 不再给导入页套外层分块
- [x] 12.6 `global.css`：`.transfer-panel` 改为纵向 flex 容器（间距 16px）承载两个分块
