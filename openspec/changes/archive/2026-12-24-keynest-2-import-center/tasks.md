# Tasks

## 1. 错误码与常量

- [x] 1.1 在 `src/shared/error-codes.ts` 新增 `E_IMPORT_UNSUPPORTED_FORMAT`、`E_IMPORT_EMPTY`、`E_IMPORT_FILE_TOO_LARGE`、`E_IMPORT_TOO_MANY_ROWS`、`E_IMPORT_READ_FAILED` 及固定中文文案；验证 `npm run test -- src/test/unit/shared/error-codes.test.ts` 通过
- [x] 1.2 在 `src/shared/constants.ts` 新增 `EXTERNAL_IMPORT_MAX_BYTES`（16 MiB）与 `EXTERNAL_IMPORT_MAX_ROWS`（20000）；验证 `npm run typecheck` 通过

## 2. CSV 词法解析

- [x] 2.1 新增 `src/shared/import/csv.ts`：`parseCsv(text)` 返回 `{ rows: string[][]; errors: { row: number; reason: ErrorCode }[] }`，实现 RFC 4180 子集（双引号包裹、内嵌逗号与换行、`""` 转义、UTF-8 BOM、CRLF/LF、空行、未闭合引号按行失败）；验证 `npm run typecheck` 通过且无 `any`
- [x] 2.2 新增 `src/test/unit/shared/import-csv.test.ts`：引号包裹、内嵌逗号、内嵌换行、`""` 转义、BOM、CRLF、LF、空行、单列表格、未闭合引号、引号后多余字符、空字符串输入；验证 `npm run test -- src/test/unit/shared/import-csv.test.ts` 通过

## 3. 第三方导入规范化

- [x] 3.1 新增 `src/shared/import/external-import.ts`：列名规范化与映射、必填列校验、逐行规范化、失败报告、文件夹到分类映射、大小与行数上限校验；验证 `npm run typecheck` 通过
- [x] 3.2 新增 `src/test/unit/shared/external-import.test.ts`：Chrome/Edge 表头、Firefox 表头、未知列忽略、缺必填列、空文件、只有表头、部分行字段数不符、名称由 host 推导、名称与网址都为空、空网址、密码前导零与首尾空格、类型恒为 `website`、文件夹复用已有分类、超大小上限、超行数上限；验证 `npm run test -- src/test/unit/shared/external-import.test.ts` 通过

## 4. 主进程解析入口与 IPC

- [x] 4.1 `src/main/services/transfer.ts` 新增 `parseExternalImportFile`：校验路径已授权且扩展名为 `.csv`、读取文件、调用纯函数解析、返回规范化凭据与失败清单；验证 `npm run test -- src/test/unit/main/transfer.test.ts` 通过
- [x] 4.2 新增 `dialog:pick-external-import-file` 与 `vault:parse-external-import` 两个通道，同步通道常量、IPC 类型、preload、主进程 handler、契约测试五处；验证 `npm run test -- src/test/unit/framework/ipc-contract.test.ts src/test/unit/main/transfer-handlers.test.ts` 通过

## 5. 渲染进程来源选择、预览与策略

- [x] 5.1 `ImportPanel.tsx` 新增来源选择（加密 `.vault` / 第三方 CSV），CSV 分支调用解析通道并展示预览（凭据、账号项、分类、冲突数量与失败行表格，不含任何字段值）；验证 `npm run typecheck` 通过
- [x] 5.2 扩展 `src/test/unit/renderer/transfer-import.test.tsx` 覆盖来源切换、CSV 预览数量、失败行展示、缺列错误、预览不含密码/卡号/备注全文；验证 `npm run test -- src/test/unit/renderer/transfer-import.test.tsx` 通过
- [x] 5.3 第三方来源强制只提供合并策略（不显示覆盖选项），冲突初始 resolution 为 `keep-current`，支持逐项与批量修改；验证 5.2 的用例通过
- [x] 5.4 导入结果统计增加失败行数，失败清单在结果页保留、关闭对话框即丢弃；验证 5.2 新增用例通过
- [x] 5.5 扩展 `src/test/e2e/transfer.spec.ts` 端到端走通「选择 CSV → 预览 → 合并 → 结果统计」；验证 `npm run test:e2e -- transfer.spec.ts` 通过

## 6. 文档

- [x] 6.1 新增 `docs/IMPORT_CENTER.md`：支持来源、列名映射表、大小与行数上限、失败处理、明文安全边界、回滚方式；验证文档中的命令与 `package.json` 脚本一致
- [x] 6.2 更新 `AGENTS.md` §1 的明文导入例外说明与 `docs/ARCHITECTURE.md` 的 shared/main 分层清单；验证文档描述与实现一致

## 7. 收口验证

- [x] 7.1 运行 `npm run verify`；验证 typecheck、lint、format、test、openspec validate 全部通过
- [x] 7.2 运行 `npm run dist`；验证退出码为 0 且 `dist/KeyNest-Setup-*.exe` 生成

## Workflow follow-up

- 用户确认后归档本变更（`/openspec-archive-change keynest-2-import-center`），归档会同步主 specs。
- 归档后提交代码。