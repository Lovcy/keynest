# Proposal

## Why

现有导入只认本应用导出的加密 `.vault`：从 Chrome/Edge/Firefox 迁移过来的用户必须先借助第三方工具中转，迁移成本高。同时导入没有逐行失败反馈，格式不对的行会被静默丢弃，用户无法判断到底导入了什么。

## What Changes

- 新增第三方明文导入：支持 Chrome、Edge、Firefox 导出的 CSV，按列名映射，忽略未知列
- 新增纯函数解析层：CSV 词法解析（RFC 4180 引号、内嵌逗号与换行、BOM、CRLF）→ 规范化凭据 + 逐行失败报告；不写盘、不联网
- 导入流程扩展为「选择来源 → 预览 → 冲突处理 → 应用」，预览在写库前展示凭据、账号项、分类数量与失败行
- 第三方导入只允许「合并」策略，冲突默认「保留当前」，用户可逐项或批量改为「使用导入」「两者都保留」
- 第三方导出的文件夹映射为分类（Chrome/Edge/Firefox 的 CSV 不含文件夹列，本阶段实际不产生分类，规则留给后续适配器）
- 解析失败的行在预览页列出「行号 + 固定原因」，仅本次导入会话保留，关闭对话框即丢弃
- 明文导入的二次确认与安全提示：文件含明文密码，导入后立即随密码库加密落盘，过程中不写临时文件、不落日志
- `AGENTS.md` 增加明文 CSV 导入的例外说明：仅限固定适配器的 CSV，不接受任意 CSV 的字段映射

## Capabilities

### New Capabilities

- `external-import`: 第三方明文导出文件的解析与规范化——按列名映射、类型识别、逐行失败报告、文件夹到分类的映射规则

### Modified Capabilities

- `vault-transfer`: 导入流程增加第三方来源、解析预览、默认只新增的合并策略、失败记录展示与明文导入安全提示

## Impact

- `src/shared/` 新增 CSV 词法解析与第三方导入规范化模块（纯函数，可单测）
- `src/main/services/transfer.ts` 新增明文文件读取与解析入口；`src/main/ipc/` 新增文件选择对话框与解析通道
- `src/shared/ipc-channels.ts` 新增通道，需同步常量、IPC 类型、preload、主进程 handler、契约测试五处
- `src/renderer/src/components/transfer/ImportPanel.tsx` 扩展来源选择与预览表格
- `src/shared/error-codes.ts` 新增固定错误码与文案
- 不引入新依赖：CSV 解析自行实现，避免第三方解析器的供应链面
- 文档：新增第三方导入说明，`AGENTS.md` 更新明文导入例外