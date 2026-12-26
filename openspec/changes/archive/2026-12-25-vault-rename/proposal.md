# Proposal

## Why

密码库名称目前只在创建时填写一次，之后在设置页只读显示，用户误填或希望按用途区分多个密码库时无法修正。补充修改密码库名称能力，让用户在解锁状态下可以随时更正名称，同时不改变磁盘文件位置与既有加密格式。

## What Changes

- 设置页新增「密码库名称」编辑项：解锁状态下展示当前名称，支持修改并保存；未解锁时不可编辑。
- 修改范围仅限加密 payload 中的 `vault.name` 元数据，**不重命名、不移动**磁盘上的 `.vault` 文件。
- 名称校验沿用创建时的规则：去首尾空白、必填、1–64 字符，允许与其他密码库重名。
- 名称修改立即复用既有原子保存链路写盘并递增 `revision`；保存失败（如文件被外部修改、文件被占用等）时恢复原名称并显示固定错误。
- 改名成功后当前会话内所有名称展示立即同步：侧栏、首页标题、锁定页提示、导出对话框默认文件名，以及浏览器扩展 `GET_VAULT_STATUS` 返回的密码库名称；无需重新解锁。
- 不新增 IPC 通道、不改变加密容器格式、不改变导入覆盖时的 `keepCurrentName` 行为。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `vault-session`: 新增「修改密码库名称」需求，包括校验规则、立即原子保存、失败回滚与会话内名称同步。

## Impact

- 共享层：`src/shared/schemas/vault.ts`（复用 `vaultNameSchema` 与新增输入 schema，如需要）
- 主进程：`src/main/services/session.ts`（保存成功后同步会话 `vaultName`）
- 渲染进程：`src/renderer/src/stores/vault-store.ts`、`src/renderer/src/stores/session-store.ts`、`src/renderer/src/routes/SettingsPage.tsx`
- 测试：主进程会话测试、vault-store 测试、设置页组件测试
- 不变更：`src/shared/ipc-channels.ts`、`src/preload/`、磁盘 `.vault` 文件命名与位置
