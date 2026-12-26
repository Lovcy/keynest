# Proposal

## Why

M6 已完成导入导出，但应用级设置仍只返回内置默认值，`settings.json` 服务与 `settings:get/update` 仍未实现；设置页只有改密与导入导出，欢迎页没有最近密码库，首页也没有备份提醒。用户重启应用后会丢失主题、启动行为与提醒开关，无法在界面调整自动锁定与剪贴板清理时长，也无法直观看到“是否存在未备份修改”。M7 补齐本地设置持久化、密码库安全设置、最近密码库与备份提醒，使应用在离线、无服务端前提下具备完整的个人使用配置能力。

## What Changes

- 新增主进程 `SettingsService`：在用户数据目录读写 `settings.json`，zod 校验字段，损坏时备份为 `settings.json.corrupt-<时间戳>` 并重置默认值；免安装模式使用可执行文件旁 `data/`。
- 注册 `settings:get` 与 `settings:update`，`app:bootstrap` 返回真实设置与最近密码库；最近密码库保存绝对路径、去重并按最近使用排序，最多 5 条。
- 设置页新增“应用设置”：主题（浅色 / 跟随系统）、启动时打开上次密码库、备份提醒开关；“密码库设置”：自动锁定时间与剪贴板自动清除时间，修改后立即作用于当前会话并随密码库保存。
- 欢迎页展示最近密码库列表；可从列表直接打开，文件缺失或无法读取时给出提示并允许移除该记录。
- 启动时若开启“打开上次密码库”且存在记录的路径，自动进入该密码库的锁定页；失败则回退欢迎页并保留提示。
- 首页新增备份提醒条：存在未备份修改且从未导出或距上次导出超过 7 天时显示；用户可关闭，关闭仅对本次会话生效。
- 设置页展示备份状态：最近导出时间、最近修改时间与是否存在未备份修改，仅本地计算。

## Capabilities

### New Capabilities

- `app-settings`: 应用级设置的持久化、校验、损坏恢复、最近密码库与启动行为，以及设置页中的应用设置交互。
- `backup-reminder`: 基于 `lastExportedAt` / `updatedAt` 的备份状态展示与首页提醒规则、会话内关闭与设置开关。

### Modified Capabilities

- `vault-session`: 解锁状态下修改自动锁定时间后立即重设计时器并随密码库保存。
- `clipboard-safety`: 解锁状态下修改剪贴板自动清除时长后，后续复制立即使用新时长。

## Impact

- 主进程：`services/settings.ts`（新实现）、`ipc/index.ts`、`services/session.ts`（自动锁定设置同步）、路径授权与 bootstrap。
- 共享层：`shared/schemas/settings.ts`（新增）、`shared/types/settings.ts`、`shared/types/ipc.ts`、`shared/constants.ts`。
- 渲染层：`App.tsx`（主题）、`SessionBridge`（启动打开）、`WelcomePage`、`HomePage`、`SettingsPage`、`vault-store` / `ui-store` / 新增 settings store。
- 测试：settings 服务容错与原子写入、IPC handler、启动/最近库、备份提醒纯函数与组件、设置页交互；沿用现有 Vitest 与 Testing Library。
- 不新增依赖、不引入网络请求；`settings.json` 不包含密码、凭据、备注或剪贴板内容。
