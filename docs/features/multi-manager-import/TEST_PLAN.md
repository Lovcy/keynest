# 多密码管理器数据导入 · 测试计划

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **上游依据**：`docs/features/multi-manager-import/REQUIREMENTS.md`、`SECURITY_REVIEW.md`

---

## 1. 测试基准

| 项 | 约定 |
| --- | --- |
| 测试数据 | 只用 `example.test` 等假数据，禁止真实凭据 |
| 夹具位置 | `src/test/fixtures/import/<来源>.csv` |
| 密码学 | 不涉及，本增量不新增密码学代码 |
| 覆盖要求 | 新增/修改的共享层模块行覆盖 ≥80%，来源识别与映射的关键分支全覆盖 |
| 禁止 | 删除既有测试、降低断言、把 NOT RUN 标为 PASS |

**夹具要求**：每份夹具必须是**真实导出格式的脱敏副本**（列名、列序、引号风格与真实导出一致，值全部替换为假数据）。不得手工臆造列名。

---

## 2. 单元测试

### 2.1 `src/test/unit/shared/source-rules.test.ts`（新增）

| 用例 | 断言 |
| --- | --- |
| 每个来源的必填列在其映射表中存在 | 规则表自洽 |
| 每个来源都有区分性列 | 消歧能力 |
| 规则表中不存在重复的来源标识 | 唯一性 |
| 每个来源都有非空的 `droppedFieldsNote` | 披露文案存在 |
| 六种来源的列名互不冲突（除已知重叠） | 识别可判别 |

### 2.2 `src/test/unit/shared/external-import.test.ts`（扩展）

**来源识别**

| 用例 | 断言 |
| --- | --- |
| Chrome 表头 | 识别为 `chrome` |
| Firefox 表头 | 识别为 `firefox` |
| Bitwarden 表头 | 识别为 `bitwarden` |
| 1Password 表头 | 识别为 `onepassword` |
| LastPass 表头 | 识别为 `lastpass` |
| KeePass 表头 | 识别为 `keepass` |
| 表头不匹配任何来源 | `source === null` |
| LastPass 与 Firefox 同时匹配 | 按区分性列判定为 `lastpass`，`ambiguous === false` |
| 完全并列的候选 | `ambiguous === true` |
| 带 BOM 与空白的表头 | 仍能识别 |

**列映射**

| 用例 | 断言 |
| --- | --- |
| Bitwarden 的 `login_uri` 映射到 url | 值正确 |
| 1Password 的 `Title` 映射到 name | 值正确 |
| LastPass 的 `extra` 映射到 notes | 值正确 |
| KeePass 的 `Web Site` 映射到 url | 值正确 |
| 大小写与首尾空白不影响匹配 | 值正确 |
| 未知列被忽略 | 不产生字段、不报错 |
| 缺少必填列 | `E_IMPORT_UNSUPPORTED_FORMAT` |
| 用户手选来源覆盖自动识别 | 按手选来源映射 |

**分组与收藏**

| 用例 | 断言 |
| --- | --- |
| 分组映射为标签 | 凭据带该标签 |
| 同名分组去重 | 只产生一个标签 |
| 嵌套分组不拆分 | 标签名为 `工作/研发` |
| 空分组 | 不产生标签 |
| Bitwarden `favorite=1` | `favorite === true` |
| Bitwarden `favorite=0` | `favorite === false` |
| LastPass `fav=true` | `favorite === true` |
| 1Password 的 Archive 列 | 不映射为收藏 |

**类型与边界**

| 用例 | 断言 |
| --- | --- |
| 所有来源的凭据类型 | 一律 `website` |
| 密码 `001234` | 原样保留六位 |
| 密码首尾带空格 | 原样保留 |
| 空网址 | 空字符串合法 |
| 引号包裹含逗号的字段 | 还原为字面值 |
| CRLF 行尾 | 正确解析 |
| 引号未闭合 | 该行失败，其余行成功 |
| 字段数与表头不符 | 该行失败 |
| 全部行失败 | `E_IMPORT_EMPTY` 且保留失败清单 |

**安全**

| 用例 | 断言 |
| --- | --- |
| 失败对象中不含字段值 | 序列化后不出现密码/用户名 |
| 解析不产生临时文件 | 解析前后目录快照一致 |
| 超长标签名 | 按既有错误码处理，不静默截断 |

### 2.3 `src/test/unit/main/transfer.test.ts`（扩展）

| 用例 | 断言 |
| --- | --- |
| 非 `.csv` 扩展名 | `E_INVALID_INPUT`，未读取文件 |
| 未授权路径 | `E_INVALID_INPUT` |
| 文件不存在 | `E_IMPORT_READ_FAILED` |
| 超过 16 MiB | `E_IMPORT_FILE_TOO_LARGE` |
| 超过 20000 行 | `E_IMPORT_TOO_MANY_ROWS` |
| 正常 CSV | 返回 payload、stats、failures、`source` |
| 手选来源 | 返回的 `source` 为手选值，`sourceOverridden === true` |
| 自动识别 | `sourceOverridden === false` |
| `.kdbx` / `.1pux` / `.json` | `E_IMPORT_UNSUPPORTED_FORMAT` |

### 2.4 `src/test/unit/main/transfer-handlers.test.ts`（扩展）

| 用例 | 断言 |
| --- | --- |
| `source` 为合法枚举 | 透传到服务层 |
| `source` 为非法值 | `E_INVALID_INPUT` |
| `source` 缺省 | 服务层按自动识别执行 |

### 2.5 `src/test/unit/renderer/transfer-import.test.tsx`（扩展）

| 用例 | 断言 |
| --- | --- |
| 展示识别出的来源 | 界面出现来源名称 |
| 无法识别时展示手选入口 | 出现来源选择控件 |
| 展示被丢弃字段说明 | 出现 `droppedFieldsNote` 文案 |
| 预览不含秘密 | 不出现密码、卡号、完整用户名 |
| 失败清单只含行号与原因 | 不含字段值 |
| 导入前备份失败 | 中止导入并提示 |
| 冲突默认保留当前 | 初始选择为 `keep-current` |
| 导入成功展示统计 | 新增/覆盖/跳过/失败计数 |

### 2.6 `src/test/unit/framework/ipc-contract.test.ts`（扩展）

| 用例 | 断言 |
| --- | --- |
| `ParseExternalImportInput` 含可选 `source` | 类型契约一致 |
| `ExternalImportResult` 含 `source` | 类型契约一致 |

### 2.7 `src/test/unit/main/preload.test.ts`（确认）

| 用例 | 断言 |
| --- | --- |
| `parseExternalImport` 透传 | 通道名与参数不变 |

---

## 3. 集成测试

### 3.1 `src/test/integration/vault-lifecycle.test.ts` 扩展

| 用例 | 断言 |
| --- | --- |
| 六来源 CSV 依次导入同一库 | 数据累加，标签复用 |
| 两次导入同一文件 | 冲突被检出，不产生重复凭据 |
| 导入后锁定再解锁 | 数据完整 |
| 导入后导出再导入 | 数据完整 |

### 3.2 新增 `src/test/integration/multi-manager-import.test.ts`

| 用例 | 断言 |
| --- | --- |
| 端到端：读文件 → 识别 → 映射 → payload | payload 内容与预期一致 |
| 分组标签进入 payload.tags | 标签数与去重正确 |
| 收藏标记进入 payload | `favorite` 正确 |
| 失败行不阻断整批 | 其余行完整导入 |

---

## 4. E2E 测试

### 4.1 `src/test/e2e/vault-flow.spec.ts` 扩展

| 用例 | 断言 |
| --- | --- |
| 导入 Bitwarden CSV | 预览显示来源与凭据数，应用后凭据出现在列表 |
| 导入 KeePass CSV | 分组标签出现在凭据上 |
| 导入非 CSV 文件 | 显示固定错误，当前库不变 |

### 4.2 回归 E2E

| 用例 | 断言 |
| --- | --- |
| 既有 `.vault` 导入 | 行为不变 |
| 既有 Chrome CSV 导入 | 行为不变 |
| 多密码库切换 | 行为不变 |

---

## 5. 回归测试清单（每阶段必跑）

| 编号 | 回归项 | 位置 |
| --- | --- | --- |
| G1 | 加密导入 / 导出 | `transfer.test.ts` |
| G2 | 冲突处理与合并 | `merge.test.ts` |
| G3 | 导入前备份与保留份数 | `backups` 相关测试 |
| G4 | 多密码库切换与清单 | `vault-library-page.test.tsx`、`vault-lifecycle.test.ts` |
| G5 | 容器格式与迁移 | `crypto.test.ts`、`vault-migration` 相关测试 |
| G6 | IPC 契约 | `ipc-contract.test.ts` |
| G7 | 浏览器桥接 | `browser-bridge` 相关测试 |
| G8 | 设置容错 | `settings-service.test.ts` |
| G9 | 日志白名单 | `logger` 相关测试 |

---

## 6. 门禁与执行命令

| 命令 | 是否 verify 门禁 | 说明 |
| --- | --- | --- |
| `npm run verify` | ✅ | typecheck + lint + format:check + test + openspec:validate |
| `npm run typecheck` | ✅（含于 verify） | 单独执行定位类型错误 |
| `npm run test -- <file>` | ❌ | 任务级验证 |
| `npm run test:e2e` | ❌ | Playwright，单独执行 |
| `npm run dev` | ❌ | 实际 UI 验证，必须执行并如实记录 |

**完成定义**：`npm run verify` 全绿 + `npm run test:e2e` 全绿 + `npm run dev` 实测通过。未实际执行的项必须在验收报告中标记为 NOT RUN，不得标为 PASS。

---

## 7. 测试报告模板

验收报告的测试结果章节按以下格式记录：

```
| 命令 | 结果 | 用例数 | 耗时 | 备注 |
| --- | --- | --- | --- | --- |
| npm run verify | PASS / FAIL | N passed | Ns | |
| npm run test:e2e | PASS / FAIL / NOT RUN | N passed | Ns | |
| npm run dev | PASS / FAIL / NOT RUN | — | — | 实测项列举 |
```

任何 NOT RUN 项必须写明原因与影响范围。
