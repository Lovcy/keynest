# Design

## Context

见 `proposal.md` 的 Why。现有约束决定实现方式：

- 渲染进程 `vaultStore` 持有权威 payload；`updatePayload` 递增 `vault.revision`、更新 `updatedAt` 并调度 500ms 防抖保存（`src/renderer/src/stores/vault-store.ts:171`）。
- 保存统一走 `vault:save` → `session.save()` → `saveVaultFile` 的原子链路（临时文件 + fsync + 重命名）；主进程用 `saveVaultInputSchema` 对整份 payload（含 `vaultNameSchema`）二次校验。
- `session.performSave` 成功后只更新内存中的 `payload` 与文件快照，**不刷新** `vaultName`；`vaultName` 只在创建/解锁时写入（`src/main/services/session.ts:146`、`:379`）。
- 浏览器扩展 `GET_VAULT_STATUS` 读取 `session.getSession().vaultName`（`src/main/services/browser-bridge.ts:200`）；导出对话框默认文件名读取 `payload.vault.name`（`src/renderer/src/components/transfer/ExportPanel.tsx:27`）。
- 设置页的密码库级设置目前直接通过 `updatePayload` 修改并随防抖链路保存（`src/renderer/src/routes/SettingsPage.tsx:92`）。

## Goals / Non-Goals

**Goals:**

- 复用既有保存链路与唯一写入者模型，不引入第二条写盘路径或新的 IPC 通道。
- 名称修改立即落盘；失败时界面与会话都回到修改前状态，磁盘文件零改动。
- 保存成功后，主进程会话名称与渲染进程展示同步更新，扩展查询与导出默认名自动跟上。

**Non-Goals:**

- 不重命名、不移动 `.vault` 文件，不修改最近密码库路径。
- 不改变加密容器、schemaVersion、导入导出的 `keepCurrentName` 行为。
- 不做改名历史、二次确认弹窗或名称唯一性检查。

## Decisions

### D1. 渲染进程发起改名，复用 `vault:save` 原子保存链路

**选择**：在 `vaultStore` 新增 `renameVault(name)`：校验并归一化名称后调用 `updatePayload` 改 `vault.name`，随即 `await flushVaultSave()` 立即落盘；不新增 IPC 通道。

**理由**：renderer 是唯一写入者且持有最新 payload，复用 `vault:save` 可以自然把改名与防抖窗口内尚未保存的其它编辑合并成同一次原子保存；主进程已有的 `saveVaultInputSchema`（内含 `vaultNameSchema`）继续完成二次校验。若由主进程直接改并写盘，renderer 下一次整份保存会覆盖主进程的改名，或反之丢弃 renderer 未保存编辑（与浏览器保存增量相同的 revision 竞争问题）。

**备选**：新增 `vault:rename` IPC 由主进程修改并保存。否决——需要同步 5 处 IPC 契约，且必须处理主进程与 renderer payload 的合并与并发编辑，复杂度更高。

### D2. 主进程在保存成功后同步会话 `vaultName`

**选择**：`SessionService.performSave` 在 `saveVaultFile` 成功后把 `this.vaultName` 设为 `payload.vault.name`；revision 过期被跳过的保存不更新。

**理由**：扩展 `GET_VAULT_STATUS` 与 `vault:get-session` 都读取会话的 `vaultName`。在此处同步后，改名、导入覆盖改名等所有成功保存都会让会话名称与文件一致，无需依赖重新解锁或额外事件。保存失败时不会走到该赋值，会话保持原名。

### D3. 失败回滚只撤销名称变更

**选择**：`renameVault` 在保存失败时恢复修改前的 `vault.name`（无并发编辑时一并恢复修改前的 `revision`、`updatedAt` 与 `dirty` 状态），保留 `saveError` 供界面提示固定错误文案；返回失败结果由设置页展示。

**理由**：保存失败说明磁盘文件没有变化，界面必须与文件一致；但不回滚整份 payload，避免丢弃改名期间防抖窗口内用户已做的其它编辑。固定错误文案复用 `ERROR_MESSAGES`，不拼接文件路径或内容。

### D4. 设置页在「密码库设置」卡片内提供名称编辑

**选择**：在现有 `VaultSettingsCard` 中新增「密码库名称」输入与保存按钮，解锁才可编辑。提交前用 `vaultNameSchema` 归一化与校验；空/超长显示固定校验提示；与当前名称相同则视为无操作。保存成功后调用会话 store 的 `setVaultName` 更新当前会话名称，并显示成功提示；失败显示固定错误文案。

**理由**：与自动锁定、剪贴板清除等库级设置位于同一卡片，用户查找路径一致；侧栏、首页标题、锁定页提示都订阅 `sessionStore.vaultName`，导出默认名读取 `vaultStore.payload.vault.name`，保存成功后自动同步。

## Risks / Trade-offs

- [防抖窗口内已有未保存编辑，改名时一并保存] → 符合「立即原子保存」，失败时只回滚名称，其它编辑保持待保存状态。
- [改名保存与其它保存并发] → `vault-store` 现有 `saveChain` 串行化保存；`renameVault` 通过 `flushVaultSave` 排在队尾。
- [保存失败后 `dirty` 与 `lastSavedAt` 语义] → 回滚后恢复改名前的 `dirty`，`saveError` 保持可见直到下次成功保存或清除。
- [导入覆盖改名等其它路径改变 `vault.name` 时，主进程会话名现在是保存后即更新] → 属于行为改善，需更新相关测试期望。

## Migration Plan

无数据迁移。`.vault` 结构与 `schemaVersion` 不变，旧版本打开改名后的文件仍可正常读取。
