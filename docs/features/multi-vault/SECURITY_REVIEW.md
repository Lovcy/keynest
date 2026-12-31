# 多密码库管理 · 安全评审

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **上游依据**：`AGENTS.md` §1 不可越界项、§5 代码与安全规范、§6 UI 约束

---

## 1. 威胁模型

多密码库引入的新攻击面集中在三处：

1. **跨库写入**：渲染进程残留上一个库的 payload，被写入新库。
2. **跨库覆盖**：导出或恢复操作命中另一个库的文件。
3. **元数据泄露**：库清单把路径与别名以明文写入 `settings.json`。

不涉及：网络传输、服务端、数据库、云同步（`AGENTS.md` §1 全部禁止项均未引入）。

---

## 2. 风险清单

### R1 · 导出覆盖另一个库（高）

**现状**：`src/main/services/transfer.ts:50` 只校验导出目标 `≠ 当前库路径`。

**问题**：多库场景下，用户把库 A 导出到库 B 的路径时，`writeFileAtomic` 会直接覆盖 B，造成静默数据丢失。

**对策**：

- 导出目标路径 SHALL 不等于任何已知库路径（`vaultLibrary` ∪ `recentVaults` ∪ 当前会话路径）。
- 命中时返回 `E_INVALID_INPUT`，不写盘。
- 比较使用与 `settings.ts` 一致的 `pathKey`（Windows 小写化）。

**回归测试**：`src/test/unit/main/transfer.test.ts` 新增用例。

### R2 · 切换丢失未保存修改（高）

**现状**：`VaultShell.handleClose`（:100-120）直接 `vault:close`；`session.close()` 立即 `clearSensitive()`。渲染进程的 500ms 防抖定时器可能尚未触发。

**问题**：窗口期内的修改静默丢失。多库切换会显著放大该风险。

**对策**：

- 切换与关闭前 SHALL 调用 `flushVaultSave()`。
- 落盘失败 SHALL 中止流程并显示固定错误，保持当前会话。
- 该修复同时覆盖既有的「关闭密码库」路径。

### R3 · 切换后渲染进程残留（中高）

**现状**：`vault-store.ts` 的 `saveTimer` / `saveChain` 是**模块级单例**，不随 `clear()` 重置。

**问题**：旧定时器触发时 `performSave` 会因 `payload.vault.id !== header.vaultId` 抛 `E_INVALID_PAYLOAD`。**不会写错库**（主进程硬闸门），但会经 `saveError` 事件弹出误导性错误提示。

**对策**：

- 切换时调用 `clearSaveTimer()` 并重置 `saveChain`。
- 切换后执行 `useVaultStore.clear()`、`useUiStore.resetFilters()`。

**不变量**：`SessionService.performSave` 的 `vaultId` 校验是最后一道防线，不得移除。

### R4 · 剪贴板跨库残留（中）

**现状**：`vault:close` 的 handler 会 `clipboard.clearIfOwned()`。

**对策**：切换流程复用同一 `vault:close` 通道，因此自动继承该清理。不得在切换路径上绕过 `vault:close`。

### R5 · 备份恢复到错误的库（中）

**现状**：`backups.ts` 全部以 `session.getSession().filePath` 为基准，`assertBackupPath` 要求「同目录 + `<库名>.backup-<时间戳>.vault`」。

**问题**：多库后用户可能忘记当前打开的是哪个库，把备份恢复到非预期目标。

**对策**：

- 备份页 SHALL 显著显示当前库名称与路径。
- 恢复二次确认弹窗 SHALL 包含当前库名称与路径。
- 不改变 `assertBackupPath` 的校验强度。

### R6 · 库清单元数据明文持久化（中）

**现状**：`settings.json` 将新增 `path`、`alias`、`addedAt`、`lastOpenedAt`。

**问题**：路径与别名本身是明文，可能反映用户用途（如 `D:\工作\公司后台.vault`）。

**对策**：

- 清单**只允许**存放路径、别名与时间戳；不得存放凭据名称、用户名、密码、PIN、卡号、备注或任何 payload 片段。
- 在 `docs/PRIVACY.md` 与设置页明确说明该字段的用途与内容。
- 别名由用户自定义，应用不自动生成可能含敏感信息的别名。

### R7 · 未解锁库的显示名不可知（低）

**现状**：`vault.name` 只存在于加密 payload 内。

**对策**：由 `alias` 解决；无别名时回退文件名，与现状一致。不引入「解锁前解密名称」的机制。

### R8 · 同目录下库名互为前缀（低）

**现状**：`assertBackupPath` 用 `startsWith(prefix)` 匹配。

**问题**：若用户把某个库命名为 `<另一个库名>.backup-<时间戳>.vault`，前者会把它误认为自己的备份。

**评估**：概率极低，且需要用户主动构造该文件名。**记录为已知边界**，不在本增量修改校验逻辑（修改会放松既有约束）。

### R9 · 路径授权只增不减（低）

**现状**：`src/main/services/paths.ts` 的 `grantedPaths` 是进程级 `Set`，只增不减。

**评估**：授权只来自系统对话框，渲染进程无法自行注入路径。切换后旧路径仍授权不构成越权。`resetVaultPathGrants()` 已存在供测试使用。

---

## 3. 安全不变量（实现时不得违反）

1. `.vault` 容器格式、KDF 参数、AEAD 算法、密钥层级、AAD 构造、nonce 规则**全部不变**。
2. 主密码、KEK、DEK **不得**进入渲染进程、扩展、日志、设置文件或错误信息。
3. 锁定与切换时 SHALL 执行 `dek.fill(0)` 并清空 payload。
4. 渲染进程 SHALL NOT 直接访问 `fs`、任意路径读写或 Node API。
5. 所有 IPC 入参 SHALL 经 zod 二次校验；所有响应 SHALL 为 `Result<T>`。
6. 文件路径 SHALL 只来自系统对话框、库清单或当前会话。
7. `contextIsolation`、`sandbox`、`nodeIntegration: false`、`webSecurity`、CSP `connect-src 'none'` **不得放宽**。
8. 日志只记录结构化白名单字段；键名匹配 `/password|secret|token|credential|master/i` 的字段必须丢弃。
9. 密码、PIN、卡号按原始字符串处理：不 trim、不转数字、不改大小写、不丢前导零。

---

## 4. 安全断言（测试必须覆盖）

| 断言 | 位置 |
| --- | --- |
| 导出的 `.vault` 中无可读密码/PIN/卡号明文 | `src/test/unit/main/transfer.test.ts` |
| 备份文件中无可读明文 | `src/test/unit/main/backups.test.ts` |
| `settings.json` 中不含凭据内容，只含路径与别名 | `src/test/unit/main/settings-service.test.ts` |
| 日志中不含密码、PIN、卡号、完整 URL、用户名 | `src/test/unit/main/logger-sanitize.test.ts` |
| 切换后 `session.getUnlockedPayload()` 在锁定态返回 `null` | `src/test/unit/main/session.test.ts` |
| 旧库 payload 无法写入新库（`E_INVALID_PAYLOAD`） | `src/test/unit/main/session.test.ts` |
| 导出目标命中已知库路径时被拒绝 | `src/test/unit/main/transfer.test.ts` |

---

## 5. 明确不做的事

- 不引入服务端、数据库、云同步、遥测、自动更新。
- 不引入第三方密码学实现（只用 Node 官方 `crypto`）。
- 不引入网络请求库、远程字体、CDN。
- 不放宽任何 Electron 安全配置。
- 不把「打开网站」描述为「已登录」。
