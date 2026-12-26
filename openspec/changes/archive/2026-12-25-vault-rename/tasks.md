# Tasks

## 1. 主进程会话名称同步

- [x] 1.1 在 `src/main/services/session.ts` 的 `performSave` 成功保存后把会话 `vaultName` 更新为 `payload.vault.name`（revision 过期被跳过时不更新）；在 `src/test/unit/main/session.test.ts` 补充「保存新名称后 `getSession().vaultName` 为新名称」与「保存失败保持原名称」用例，并运行 `npm run typecheck` 与 `npm run test -- src/test/unit/main/session.test.ts` 验证通过

## 2. 渲染进程改名动作

- [x] 2.1 在 `src/renderer/src/stores/vault-store.ts` 新增 `renameVault(name)`：使用 `vaultNameSchema` 校验并去首尾空白；与当前名称相同视为无操作；否则更新 `vault.name` 并立即 `flushVaultSave()`，保存失败时恢复原名称并返回固定错误；在 `src/renderer/src/stores/session-store.ts` 新增 `setVaultName` 动作；在 `src/test/unit/renderer/vault-store.test.ts` 与 `session-store` 相关测试覆盖成功、校验失败、同名、保存失败回滚与未解锁拒绝，并运行对应测试文件验证通过

## 3. 设置页名称编辑入口

- [x] 3.1 在 `src/renderer/src/routes/SettingsPage.tsx` 的密码库设置卡片新增「密码库名称」输入与保存按钮：未解锁禁用、空/超长显示固定校验提示、保存调用 `renameVault` 成功后同步 `sessionStore.vaultName` 并提示「名称已更新」，失败显示固定错误文案；在 `src/test/unit/renderer/settings-page.test.tsx` 覆盖展示当前名称、锁定禁用、校验失败、成功保存与保存失败回滚提示，并运行该测试文件与 `npm run typecheck` 验证通过

## 4. 集成验证与收口

- [x] 4.1 补充/确认会话快照、浏览器桥接 `GET_VAULT_STATUS` 与导出默认文件名使用新名称的测试覆盖，运行 `npm run verify` 并确认全部通过
