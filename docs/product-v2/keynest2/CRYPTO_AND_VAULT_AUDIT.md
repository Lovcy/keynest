# KeyNest 2.0 · 加密与 vault 调用链审计（阶段 0 只读审计）

- 审计日期：2026-12-24 · 基线：`main` @ `3568484`
- 结论：加密核心已落地、参数明确、测试充分。**2.0 不得更换 KDF/AEAD/密钥层级/AAD/nonce 规则/文件格式**；如需变更须单独安全设计变更。

## 1. 容器二进制布局

```
偏移 0    : "PWVB"（4 字节 ASCII 魔数）
偏移 4    : containerVersion（uint16 BE，当前 = 1）
偏移 6    : headerLength（uint32 BE）
偏移 10   : headerRaw（JSON，canonicalStringify，UTF-8，≤ 64 KiB）
偏移 10+hl: payloadCiphertext（AES-256-GCM 输出 = gzip(canonicalStringify(payload)) 密文 ‖ 16 字节 tag）
```

证据：`src/main/services/crypto.ts:185-197`（`serializeContainer`）、`src/main/services/crypto.ts:283-319`（`parseContainer`）。
测试：`src/test/unit/main/crypto.test.ts:77-92`（固定布局、Header 不含业务明文）。

## 2. Header 结构（`headerSchema`）

| 字段 | 类型/约束 | 证据 |
| --- | --- | --- |
| `containerVersion` | literal `1` | `crypto.ts:38` |
| `vaultId` | uuid | `crypto.ts:39` |
| `kdf` | `{ algo:'scrypt', n, r, p, keyLength:32, salt(base64) }` | `crypto.ts:28-35,40` |
| `cipher` | `{ algo:'aes-256-gcm', tagLength:16 }` | `crypto.ts:41-44` |
| `wrappedDek` | `{ nonce(base64), data(base64) }` | `crypto.ts:45-48` |
| `payload` | `{ nonce(base64), compression:'gzip' }` | `crypto.ts:49-52` |
| `appVersion` | string | `crypto.ts:53` |

Header 为 canonical JSON，作为 payload 加密的 AAD 一部分；不含业务明文。

## 3. 密钥层级（KEK / DEK）

```
主密码 ──scrypt(salt, N,r,p)──► KEK(32B)
                                    │ AES-256-GCM 包装
随机 DEK(32B) ◄─────────────────────┘
DEK ──AES-256-GCM──► payload 密文
```

| 项 | 值 | 证据 |
| --- | --- | --- |
| KDF | scrypt | `crypto.ts:20,170-183` |
| KDF 参数 | `DEFAULT_KDF = { n: 65536, r: 8, p: 1 }` | `crypto.ts:20` |
| KEK 长度 | 32 字节 | `crypto.ts:16,174` |
| KDF maxmem | 128 MiB | `crypto.ts:14,178` |
| salt | 16 字节随机 | `crypto.ts:15,227` |
| DEK | 32 字节随机 | `crypto.ts:16,228` |
| 包装 nonce | 12 字节随机 | `crypto.ts:17,229` |
| payload nonce | 12 字节随机（每次保存换新） | `crypto.ts:17,203` |
| tag | 16 字节 | `crypto.ts:18` |

KDF 参数边界（防恶意文件耗尽资源）：`validateKdfBounds` 要求 `n` 为 2 的幂且 `2^14 ≤ n ≤ 2^20`，`1 ≤ r ≤ 32`，`1 ≤ p ≤ 16`（`crypto.ts:102-107`）。

## 4. AEAD 与 AAD

| 用途 | AAD 构造 | 证据 |
| --- | --- | --- |
| payload 加密 | `MAGIC ‖ version(uint16 BE) ‖ headerRaw` | `crypto.ts:115-117`（`payloadAad`） |
| DEK 包装 | `canonicalStringify({ containerVersion, vaultId, kdf, cipher })` | `crypto.ts:119-131`（`wrapAad`） |

- 加密：`createCipheriv('aes-256-gcm', key, nonce)` + `setAAD(aad)`，输出 `update ‖ final ‖ getAuthTag()`（`crypto.ts:138-143`）。
- 解密：`setAAD` + `setAuthTag`，密文长度须 `> TAG_BYTES`（`crypto.ts:145-154`）。
- 密钥/ nonce 长度断言：`assertKeyAndNonce`（`crypto.ts:133-136`）。

## 5. 随机数来源

全部来自 Node 官方 `crypto`：`randomBytes`（salt/nonce）、`randomUUID`（vaultId/分类/标签/凭据/账号项 id）。**无 `Math.random`**。证据：`crypto.ts:1`、`vault-file.ts:1`、`vault-store.ts:269,319`、`CredentialFormDrawer.tsx:54,75`。

## 6. 内存清理

| 位置 | 行为 | 证据 |
| --- | --- | --- |
| 包装后 | `kek.fill(0)` | `crypto.ts:252-254` |
| 解包后 | `kek.fill(0)` | `crypto.ts:343-345` |
| 解密失败 | `dek.fill(0)` | `crypto.ts:355-358,364-367,370-373,384-387` |
| 会话清理 | `clearSensitive` → `dek.fill(0)`、置空 payload | `session.ts:339-345` |
| 改密验证 | `verified.dek.fill(0)` | `session.ts:195-199` |
| 导出/导入 | `created.dek.fill(0)` / `unlocked.dek.fill(0)` | `transfer.ts:84-86,106-108` |
| 创建失败 | `created.dek.fill(0)` | `vault-file.ts:142-145` |

> 限制：JS `Buffer.fill` 后内存仍可能被 GC 保留，非确定性擦除；托管语言固有限制，需在安全声明中如实说明。

## 7. 完整调用链

### 7.1 创建

```
CreateVaultPage.handleFinish (CreateVaultPage.tsx:35-76)
  → window.workbench.dialog.pickNewVaultPath (ipc/index.ts:129-141)
  → window.workbench.vault.create (ipc/index.ts:171)
  → handlers.create (handlers.ts:65-71)  [zod: createVaultInputSchema + 路径授权]
  → SessionService.create (session.ts:128-146)
  → createVaultFile (vault-file.ts:129-154)
      → createEmptyPayload (vault-file.ts:91-121)  [schemaVersion=2, 7 默认分类]
      → createVaultContainer (crypto.ts:223-281)
          → deriveKek → aesGcmEncrypt(dek, kek, wrapNonce, wrapAad)
          → sealWithHeader → gzip → aesGcmEncrypt(payload, dek, payloadNonce, payloadAad)
      → writeFileAtomic (vault-file.ts:256-282)
  → session.applyUnlocked + refreshFallbackBackupOnce
```

### 7.2 打开

```
OpenVaultPage/WelcomePage → dialog:pick-vault (ipc/index.ts:115-127)
  → vault:open (ipc/index.ts:172) → handlers.open (handlers.ts:73-79)
  → SessionService.open (session.ts:148-163)
  → openVaultHeader (vault-file.ts:123-127) → readVaultFile → parseContainer
  状态 → 'locked'（不持有 DEK，不返回 payload）
```

### 7.3 解锁

```
LockedScreen.handleUnlock (LockedScreen.tsx:33-63) / OpenVaultPage.handleUnlock
  → vault:unlock (ipc/index.ts:173) → handlers.unlock (handlers.ts:81-84)
  → SessionService.unlock (session.ts:165-175)
  → unlockVaultFile (vault-file.ts:156-173)
      → readVaultFile（stat→read→stat 比对 mtime/size）
      → unlockVaultContainer (crypto.ts:321-390)
          → parseContainer
          → deriveKek(password, salt, kdf)
          → aesGcmDecrypt(wrappedDek, kek, wrapNonce, wrapAad)  [失败→E_BAD_PASSWORD_OR_CORRUPT]
          → aesGcmDecrypt(payloadCiphertext, dek, payloadNonce, payloadAad)
          → gunzipSync(maxOutputLength) → JSON.parse
          → vaultPayloadSchema.safeParse（schemaVersion>2 → E_UNSUPPORTED_VERSION）
          → 校验 payload.vault.id === header.vaultId
  → session.applyUnlocked + refreshFallbackBackupOnce
```

### 7.4 保存

```
vault-store.updatePayload (vault-store.ts:154-168)  [revision+1, updatedAt]
  → scheduleVaultSave（SAVE_DEBOUNCE_MS=500, vault-store.ts:66-72）
  → vault:save (ipc/index.ts:175) → handlers.save (handlers.ts:90-93)  [zod: saveVaultInputSchema]
  → SessionService.save (session.ts:218-225)  [saveChain 串行]
  → performSave (session.ts:267-313)
      [校验 unlocked、payload.vault.id===header.vaultId、revision 单调]
  → saveVaultFile (vault-file.ts:175-206)
      [stat 比对 mtime/size → E_FILE_MODIFIED]
      [payload.vault.id===header.vaultId → E_INVALID_PAYLOAD]
      [assertPayloadIntegrity]
  → sealPayload (crypto.ts:392-399) → sealWithHeader（**新 payload nonce**）
  → writeFileAtomic
  → 更新 header/snapshot；autoLockMinutes 变化则重启计时器
```

### 7.5 锁定

```
手动：VaultShell.handleLock → vault:lock → SessionService.lock → performLock
自动：SessionService.startAutoLock(setInterval 10s) → beginLock → lock-pending 事件
      → 渲染层 flushVaultSave → vault:lock
休眠/锁屏：registerPowerLock → session.lock
performLock (session.ts:392-399)
  → clearSensitive（dek.fill(0)、payload=null、停表）
  → status='locked' → emit 'locked'
ipc/index.ts:88-97
  → clipboard.clearIfOwned()
  → broadcast vault:locked
  → 所有窗口 webContents.reload()（丢弃明文堆内存）
渲染层 SessionBridge.tsx:121-126
  → vault-store.clear() + ui-store.resetFilters() + 跳转 /locked
```

### 7.6 改密

```
SettingsPage.ChangePasswordCard → vault:change-password (ipc/index.ts:191)
  → transfer-handlers.changePassword (transfer-handlers.ts:63-67)
  → SessionService.changePassword (session.ts:177-216)
      → unlockVaultFile(旧密码) 验证
      → timingSafeEqual(verified.dek, this.dek)（不匹配→E_BAD_PASSWORD_OR_CORRUPT）
      → createSafetyBackup('pre-rekey')
      → rekeyVaultFile (vault-file.ts:208-254)
          → createVaultContainer（**复用当前 DEK，新 salt/KEK**）
          → writeFileAtomic
      → schedulePasswordChangeLock（延迟锁定）
```

### 7.7 导出

```
ExportPanel.handleExport (ExportPanel.tsx:36-90)
  → dialog:pick-export-path (ipc/index.ts:157-169)
  → vault:export (ipc/index.ts:188) → transfer-handlers.exportVault
  → exportVaultFile (transfer.ts:36-89)
      [assertUnlocked、路径授权、目标≠当前、passwordMode、密码长度]
      [passwordMode='master' → unlockVaultFile 验主密码 + matchesDek]
      [assertPayloadIntegrity]
      → createVaultContainer（**新随机 DEK+salt**）
      → writeFileAtomic → created.dek.fill(0)
```

### 7.8 导入

```
ImportPanel.chooseFile → dialog:pick-import-file (ipc/index.ts:143-155)
ImportPanel.decryptPreview → vault:decrypt-import (ipc/index.ts:189)
  → decryptImportFile (transfer.ts:91-109)
      [assertUnlocked、路径授权]
      → unlockVaultFile → assertPayloadIntegrity → countImportStats → unlocked.dek.fill(0)
ImportPanel.handleApply (ImportPanel.tsx:158-219)
  → vault:create-safety-backup（pre-import，失败即中止）
  → merge.ts（detectImportConflicts / applyOverwrite / mergePayload，纯函数）
  → vault:save
```

## 8. 原子写入与外部修改检测

| 项 | 实现 | 证据 |
| --- | --- | --- |
| 临时文件 | `.<name>.tmp-<pid>-<random8hex>`，`fs.open(..., 'wx', 0o600)` | `vault-file.ts:262-269` |
| 落盘 | `writeFile` → `sync()`（fsync）→ `close` → `rename` | `vault-file.ts:270-274` |
| 失败清理 | 关闭句柄 + `rm(tempPath, {force:true})` → `E_SAVE_FAILED` | `vault-file.ts:275-281` |
| 大小限制 | `0 < bytes ≤ VAULT_MAX_BYTES(512 MiB)` | `vault-file.ts:257-259` |
| 外部修改检测 | 读前/读后 stat 比对 `mtimeMs`+`size`；保存前比对快照 | `vault-file.ts:83-86,192-194` |
| 并发写 | `SessionService.saveChain` 串行链 | `session.ts:87,218-225` |

> 缺口：无跨进程文件锁；仅 `app.requestSingleInstanceLock()`（`src/main/index.ts:29`）。同一 vault 被两个实例打开时可能互相覆盖。

## 9. 版本策略

| 层 | 当前 | 更高版本处理 | 证据 |
| --- | --- | --- | --- |
| 容器 | `CONTAINER_VERSION = 1` | `version > 1` → `E_UNSUPPORTED_VERSION`；`version !== 1` → `E_FILE_CORRUPT` | `crypto.ts:288-290` |
| payload | `schemaVersion = 2` | `> 2` → `E_UNSUPPORTED_VERSION`；其他不匹配 → `E_FILE_CORRUPT` | `crypto.ts:369-382` |
| 设置 | `SETTINGS_VERSION = 2` | 逐字段容错；`< 2` 迁移并回写 | `settings.ts:26,104-111` |

## 10. 安全断言（测试证据）

| 断言 | 测试 |
| --- | --- |
| 容器/Header 不含主密码与业务明文 | `crypto.test.ts:90-91` |
| 错误密码统一 `E_BAD_PASSWORD_OR_CORRUPT` | `crypto.test.ts:102-107` |
| 篡改 payload 任意字节 → 认证失败 | `crypto.test.ts:138-145` |
| 篡改 KDF 参数 / wrappedDek → 解包失败 | `crypto.test.ts:147-170` |
| 拒绝坏魔数/过高版本/超长 Header | `crypto.test.ts:172-192` |
| payload vaultId 与 Header 不一致 → 拒绝 | `crypto.test.ts:194-207` |
| 保存更换 payload nonce | `crypto.test.ts:122-134` |
| 日志敏感键丢弃 | `logger-sanitize.test.ts` |
| 导出的 `.vault`/临时文件无明文 | 安全扫描测试（`payload-integrity`、E2E） |

## 11. 2.0 约束

1. 不得更换 KDF、AEAD、密钥层级、AAD、nonce 规则、文件格式（`03-架构与安全.md` §5）。
2. 新增敏感字段必须进入加密 payload；不得明文落盘。
3. 若需升 `schemaVersion`（如密码历史/回收站），必须实现幂等迁移 + 加密备份 + 失败保原文件（`04-数据迁移与浏览器扩展.md` A4）。
4. 不得把主密码、密钥、凭据、TOTP secret 发往远端或写入日志/遥测/crash report/扩展持久化存储。