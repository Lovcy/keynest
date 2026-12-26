# 导入中心（第三方 CSV）

阶段 6 在原有「加密 `.vault` 导入」之外，增加 Chrome / Edge / Firefox 导出的 CSV 导入。两类来源共用冲突检测、合并、导入前备份与结果统计。

## 1. 支持来源

| 来源 | 文件 | 说明 |
| --- | --- | --- |
| 本应用导出 | `.vault` | 加密文件，需要输入导出密码；支持覆盖与合并两种策略 |
| Chrome / Edge 导出 | `.csv` | 明文；只支持合并 |
| Firefox 导出 | `.csv` | 明文；只支持合并 |

不支持 Bitwarden、1Password 等其他来源，也不支持任意 CSV 的字段映射。

## 2. 列名映射

映射按**规范化列名**进行：去 UTF-8 BOM、去首尾空白、转小写。未知列一律忽略。

| 目标字段 | 接受的列名 | 必填 |
| --- | --- | --- |
| 网址 | `url` | 是 |
| 用户名 | `username` | 是 |
| 密码 | `password` | 是 |
| 名称 | `name`、`title` | 否 |
| 备注 | `note`、`notes` | 否 |
| 文件夹 | `folder`、`collection` | 否 |

`url`、`username`、`password` 缺任一时，整个文件判定为「不支持的导入格式」，不进入预览。

Chrome/Edge 的 CSV 表头形如 `name,url,username,password,note`；Firefox 的表头形如 `url,username,password,httpRealm,formActionOrigin,guid,...`。

> 列名映射对格式演进是容忍的（只要求三列存在），但发布前仍需要用真实导出复核一次。

## 3. 字段规范化

- **类型**：一律 `website`。不依据密码内容或网址猜测银行卡等其他类型。
- **名称**：取名称列；为空时取网址的 host；网址也为空时用 `未命名凭据`。
- **账号项**：每条凭据生成一个默认账号项，名称留空（详情页用 `getItemDisplayName` 回退显示）。
- **密码**：按原始字符串保留，不 trim、不转数字、不改大小写、不丢前导零。空密码保留为空。
- **网址**：原样保留，空字符串合法。
- **分类**：文件夹按规范化名称去重后映射为分类。Chrome/Edge/Firefox 的 CSV 不含文件夹列，因此当前不会产生分类。

## 4. 解析上限

| 限制 | 值 | 超限行为 |
| --- | --- | --- |
| 文件大小 | 16 MiB | 返回「导入文件过大」 |
| 数据行数 | 20000 行 | 返回「导入文件行数过多」 |

上限在读取文件前用 `fs.stat` 校验，避免把超大文件读进内存。

## 5. 失败行

解析逐行进行，单行失败不中止其余行。失败行记录**行号**（从 1 开始，含表头行）与**固定原因**：

| 原因 | 触发条件 |
| --- | --- |
| 引号未闭合或格式无法解析 | 引号未闭合、引号闭合后紧跟其他字符 |
| 字段数量与表头不一致 | 该行的字段数与表头不同 |
| 缺少必填字段 | 网址、用户名、密码都为空 |

失败行在预览页以表格列出，**仅本次导入会话保留**，关闭对话框即丢弃；不写日志、不落盘、不进设置。失败清单中不含任何字段值。

全部行失败时，预览显示「没有可导入的数据」，同时保留失败清单供用户查看。

## 6. 导入流程

1. 打开「导入 / 导出」→「导入」。
2. 选择来源：`本应用导出的 .vault` 或 `Chrome/Edge/Firefox 导出的 CSV`。
3. 选择文件：
   - `.vault`：输入导出密码 → 「解密并预览」。
   - `.csv`：「解析并预览」。
4. 预览：凭据、账号项、分类（仅 CSV）、冲突数量与失败行。
5. 选择策略：
   - `.vault`：覆盖或合并。
   - `.csv`：只有合并。
6. 冲突逐项或批量选择「保留当前」「使用导入」「两者都保留」。CSV 来源默认「保留当前」。
7. 「应用导入」→ 自动创建 `pre-import` 备份 → 保存 → 展示结果统计。

## 7. 安全边界

- CSV 是**明文**文件。导入过程不发起任何网络请求，不写临时文件，不把文件内容或字段值写入日志、错误信息或崩溃报告。
- 解析结果只存在于内存，导入对话框关闭后丢弃。
- 导入后立即随密码库加密落盘。
- 文件路径只能来自系统文件对话框；主进程校验路径已授权且扩展名为 `.csv`。
- 导入前自动创建当前密码库的 `pre-import` 备份，保留最近 3 份。

## 8. 开发

相关模块：

- `src/shared/import/csv.ts`：RFC 4180 子集词法解析
- `src/shared/import/external-import.ts`：列名映射、逐行规范化、失败报告、payload 构建
- `src/main/services/transfer.ts`：`parseExternalImportFile`（读取、上限校验、调用纯函数）
- `src/main/ipc/transfer-handlers.ts`：`vault:parse-external-import` handler
- `src/renderer/src/components/transfer/ImportPanel.tsx`：来源选择、预览、失败表格

IPC 通道：

| 通道 | 用途 |
| --- | --- |
| `dialog:pick-external-import-file` | 选择 CSV 文件并授权路径 |
| `vault:parse-external-import` | 主进程读取并解析 CSV |

测试：

```powershell
npm run test -- src/test/unit/shared/import-csv.test.ts
npm run test -- src/test/unit/shared/external-import.test.ts
npm run test -- src/test/unit/main/transfer.test.ts
npm run test -- src/test/unit/renderer/transfer-import.test.tsx
npm run test:e2e -- transfer.spec.ts
```

## 9. 回滚

撤销本变更即可，不涉及 vault 文件格式或 payload schema。已经导入的凭据可用回收站或 `pre-import` 备份恢复。