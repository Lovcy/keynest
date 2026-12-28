# 多密码管理器导入 · 测试样本

用于手工验证第二阶段的 CSV 导入。**全部为假数据**（`example.test` 域名、编造的密码），不含任何真实凭据。

## 文件

| 文件 | 来源 | 行数 | 用途 |
| --- | --- | --- | --- |
| `chrome-export.csv` | Chrome / Edge | 5 | 基础映射；含逗号、双引号、前导零密码、空网址 |
| `firefox-export.csv` | Firefox | 4 | 无名称列，名称应由网址 host 推导 |
| `bitwarden-export.csv` | Bitwarden | 7 | `login_*` 列映射；`folder`→标签；`favorite`→收藏；含一行 `type=card` |
| `onepassword-export.csv` | 1Password | 5 | `Title`/`Tags` 映射；`Tags` 含分号分隔的多标签 |
| `lastpass-export.csv` | LastPass | 5 | `extra`→备注、`grouping`→标签、`fav`→收藏 |
| `keepass-export.csv` | KeePass / KeePassXC | 5 | `Account`/`Web Site`/`Group` 映射 |
| `malformed-rows.csv` | Chrome 格式 | 4 | 逐行失败报告：字段数不符、必填全空、引号未闭合 |

## 手工验证步骤

1. `npm run dev` 启动应用，创建或打开一个密码库并解锁。
2. 打开「导入 / 导出」→「导入」→ 选择「其他密码管理器导出的 CSV」。
3. 「来源」保持「自动识别」，选择 `bitwarden-export.csv`，点「解析并预览」。
4. 预期：
   - 显示「识别来源：Bitwarden」与「Bitwarden 的 card 与 identity 记录专用字段、TOTP 与自定义字段不会被导入。」
   - 显示「凭据 7 条 · 账号项 7 个 · 失败 0 行」
   - 「示例银行卡」这一行类型为 `website`（不是银行卡）
5. 点「应用导入」，预期「新增 7 条」。
6. 回到列表，预期出现「工作」「生活」两个标签，其中 2 条带收藏星标（示例邮箱、示例论坛）。
7. 用 `malformed-rows.csv` 重复上述步骤，预期「失败 3 行」并逐条列出原因，成功行正常导入。

## 已知边界（用于确认行为符合预期）

- 密码 `001234` 必须原样保留六位，不得变成 `1234`。
- 备注中含逗号、双引号的字段必须完整还原。
- 空网址的凭据不应与其他凭据判为重复。
- `onepassword-export.csv` 的 `Tags` 为 `工作;财务`，按**单个标签**处理（不拆分），标签名为 `工作;财务`。
- `bitwarden-export.csv` 的 `type=card` 行按 `website` 导入，卡号等专用字段丢失。

## 与真实样本的差异

这些文件的列名取自公开资料，**尚未与真实导出核对**。若你手上有真实导出，请对照
`docs/features/multi-manager-import/DATA_MODEL.md` §1 检查列名；不一致时只需修改
`src/shared/import/source-rules.ts` 的常量。

> 注：`docs/` 与 `openspec/` 不在版本控制内（见仓库根 `.gitignore`），
> 克隆仓库时不会有这些文档；本目录的样本作为测试夹具仍然随代码分发。

## 自动校验

`src/test/unit/shared/import-samples.test.ts` 会读取本目录的样本并断言：

- 每个文件都能被解析，且没有失败行（`malformed-rows.csv` 除外，它应当报告 3 行失败）
- 每个文件被识别为预期的来源
- 前导零密码 `001234` 原样保留
- 含逗号、双引号的字段完整还原
- 空网址凭据存在
- Bitwarden 的 `type=card` 行按 `website` 导入
- 标签与收藏按预期生成

修改样本后跑 `npm run test -- src/test/unit/shared/import-samples.test.ts` 即可确认没有破坏。
