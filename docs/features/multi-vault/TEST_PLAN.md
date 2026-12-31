# 多密码库管理 · 测试计划

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **上游依据**：`AGENTS.md` §4 测试要求、`docs/features/multi-vault/REQUIREMENTS.md` §7

---

## 1. 测试基准

- 测试数据只使用 `example.test` 等假数据，禁止真实凭据。
- 加密相关使用固定 salt/DEK 的字节级测试向量 + 随机往返测试。
- 不允许为覆盖率写无断言或只断言「不抛错」的测试。
- 新增/修改的核心模块行覆盖 ≥ 80%；`settings`、`session`、`transfer` 的关键分支必须全部覆盖。

---

## 2. 单元测试

### 2.1 `src/test/unit/main/settings-service.test.ts`

| 用例 | 断言 |
| --- | --- |
| `vaultLibrary` 缺失 | 回退 `[]`，不写盘 |
| `vaultLibrary` 非数组 | 回退 `[]` |
| 条目 `path` 非法 | 丢弃该条，其余保留 |
| 条目 `alias` 非法 | 该条 `alias` 置 `null`，条目保留 |
| 条目时间戳非法 | 时间戳置默认值，条目保留 |
| 超过 `VAULT_LIBRARY_LIMIT` | 截断，保留 `lastOpenedAt` 最新的若干条 |
| 路径重复（大小写不敏感） | 去重，保留最新 |
| `addVaultEntry` | 新条目追加，`addedAt` 为当前时间 |
| `removeVaultEntry` | 只移除记录，不删文件 |
| `renameVaultEntry` | 别名去空白后保存 |
| `renameVaultEntry` 别名超 64 字符 | 抛 `E_INVALID_INPUT` |
| `recordRecentVault` | 同步更新 `lastVaultPath`、`recentVaults` 与 `lastOpenedAt` |
| `recordRecentVault` 路径不在清单 | 自动补建条目（`alias: null`） |
| `forgetRecentVault` | 不影响 `vaultLibrary` |
| **`SETTINGS_VERSION` 不变** | 载入旧版设置后 `openLastVaultOnStart` 不被强制改写 |
| `settings.json` 内容断言 | 不含密码、PIN、卡号、凭据名称 |

### 2.2 `src/test/unit/main/settings-handlers.test.ts`

| 用例 | 断言 |
| --- | --- |
| `library-list` | 返回条目数组，按 `lastOpenedAt` 倒序 |
| `library-add` 路径未授权 | 抛 `E_INVALID_INPUT` |
| `library-add` 扩展名非 `.vault` | 抛 `E_INVALID_INPUT` |
| `library-add` 别名超 64 字符 | 抛 `E_INVALID_INPUT` |
| `library-add` 多余字段 | 抛 `E_INVALID_INPUT`（strict schema） |
| `library-remove` 路径不存在 | 幂等返回当前清单 |
| `library-rename` 未解锁 | **允许**（别名不依赖解锁） |

### 2.3 `src/test/unit/main/session.test.ts`

| 用例 | 断言 |
| --- | --- |
| 解锁态 `open()` | 抛 `E_INVALID_INPUT`（切换由渲染进程先 close） |
| `close()` 后 `getUnlockedPayload()` | 返回 `null` |
| `close()` 后 DEK 已清零 | 原 Buffer 全为 0 |
| 旧库 payload 写入新库 | 抛 `E_INVALID_PAYLOAD` |
| 切换后自动锁定定时器 | 只对新库生效 |

### 2.4 `src/test/unit/main/transfer.test.ts`（R1 回归）

| 用例 | 断言 |
| --- | --- |
| 导出目标 = 当前库路径 | 抛 `E_INVALID_INPUT` |
| **导出目标 = 清单中另一个库** | 抛 `E_INVALID_INPUT`，目标文件未被修改 |
| **导出目标 = 清单中另一个库（大小写不同）** | 抛 `E_INVALID_INPUT` |
| 导出目标 = 新路径 | 成功 |
| 导出文件中无可读明文 | 字节扫描不命中密码/PIN/卡号 |

### 2.5 `src/test/unit/renderer/vault-store.test.ts`

| 用例 | 断言 |
| --- | --- |
| 切换时 `clearSaveTimer` | 待执行的防抖保存被取消 |
| 切换后 `saveChain` 重置 | 不残留上一次保存的 Promise 链 |
| `clear()` 后 `payload` | 为 `null` |

### 2.6 `src/test/unit/renderer/vault-library-page.test.tsx`（新增）

| 用例 | 断言 |
| --- | --- |
| 渲染清单 | 显示名称、路径、最近打开时间 |
| 无别名未解锁 | 显示文件名 |
| 切换成功 | 依次调用 `flushVaultSave` → `vault.close` → `vault.open` |
| 切换时保存失败 | 中止，不调用 `vault.open`，显示错误 |
| 重命名 | 调用 `vault.libraryRename` |
| 移除 | 二次确认后调用 `vault.libraryRemove` |
| 空清单 | 显示空状态与「创建/打开」入口 |

### 2.7 `src/test/unit/renderer/vault-shell.test.tsx`

| 用例 | 断言 |
| --- | --- |
| 关闭前 flush | `flushVaultSave` 在 `vault.close` 之前被调用 |
| flush 失败 | 不调用 `vault.close`，显示错误 |

### 2.8 `src/test/unit/framework/ipc-contract.test.ts`

- 4 个新通道在「通道常量 / IPC 类型 / preload / 主进程 handler / 契约测试」5 处全部登记。

---

## 3. 集成测试

### 3.1 `src/test/integration/vault-lifecycle.test.ts`

| 用例 | 断言 |
| --- | --- |
| 创建 A → 创建 B | 两个 `.vault` 文件独立存在，salt 与 DEK 不同 |
| A 解锁 → 切换 B → 解锁 B | B 的 payload 不含 A 的任何凭据 |
| A 的错误密码 | 不影响 B 的解锁 |
| 切换后 A 的 payload 写入 B | 抛 `E_INVALID_PAYLOAD` |
| 关闭后重启 | 库清单完整，两个库均可重新打开 |

### 3.2 `src/test/integration/legacy-vault-format.test.ts`

- 既有单库文件无需迁移即可打开；`schemaVersion` 仍为 5；容器字节布局不变。

---

## 4. E2E 测试

### 4.1 `src/test/e2e/vault-flow.spec.ts` 扩展

| 用例 | 步骤 |
| --- | --- |
| 多库创建与切换 | 创建 A → 添加凭据 → 切换 B → 创建 B → 切换回 A → 断言 A 的凭据仍在 |
| 隔离断言 | B 的首页不含 A 的凭据名称 |
| 错误密码隔离 | 在 B 的解锁页输入 A 的密码 → 失败 → A 仍可正常解锁 |
| 未保存修改落盘 | 编辑凭据后立即切换 → 切回后断言修改存在 |
| 重启后清单 | 重启应用 → 库管理页显示两个库 |

### 4.2 回归 E2E

`credentials.spec.ts`、`transfer.spec.ts`、`startup.spec.ts`、`performance.spec.ts` 全部保持通过。

---

## 5. 回归测试清单（每阶段必跑）

- [ ] 创建密码库
- [ ] 解锁密码库
- [ ] 凭据 CRUD
- [ ] 搜索
- [ ] 密码生成器
- [ ] 密码历史
- [ ] 安全中心
- [ ] 回收站
- [ ] 加密导入导出
- [ ] 备份与恢复
- [ ] 自动锁定
- [ ] 剪贴板清理
- [ ] 浏览器扩展原有功能（`npm run test:e2e:extension`）

---

## 6. 门禁与执行命令

| 检查 | 命令 | 是否 verify 门禁 |
| --- | --- | --- |
| TypeScript | `npm run typecheck` | ✅ |
| ESLint | `npm run lint` | ✅ |
| Prettier | `npm run format:check` | ✅ |
| 单元 + 集成 | `npm run test` | ✅ |
| OpenSpec | `npm run openspec:validate` | ✅ |
| 全量门禁 | `npm run verify` | — |
| E2E | `npm run test:e2e` | ❌ 需单独执行 |
| 扩展 E2E | `npm run test:e2e:extension` | ❌ 需单独执行 |
| 性能 | `npm run benchmark` | ❌ 需单独执行 |

> `scripts/verify.mjs` 实际只跑前 5 项；E2E 与 benchmark 必须单独执行并如实记录结果。

---

## 7. 测试报告模板

| 检查项目 | 结果 | 说明 |
| --- | --- | --- |
| TypeScript | PASS / FAIL / NOT RUN | |
| ESLint | PASS / FAIL / NOT RUN | |
| Prettier | PASS / FAIL / NOT RUN | |
| 单元测试 | PASS / FAIL / NOT RUN | 通过/失败数量 |
| 集成测试 | PASS / FAIL / NOT RUN | |
| E2E 测试 | PASS / FAIL / NOT RUN | |
| OpenSpec | PASS / FAIL / NOT RUN | |
| 安全检查 | PASS / FAIL / NOT RUN | 风险说明 |
| 回归测试 | PASS / FAIL / NOT RUN | |

**严禁将 NOT RUN 标记为 PASS。**
