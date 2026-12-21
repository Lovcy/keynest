# Tasks

## 1. 共享设置校验与备份提醒规则

- [x] 1.1 新增 `src/shared/schemas/settings.ts`：主题枚举、应用设置读取 schema、仅含可编辑字段的 strict 更新 schema 与移除最近记录入参；用单元测试覆盖合法、未知字段、非法主题与空补丁。
- [x] 1.2 新增 `src/shared/backup-reminder.ts`：`getBackupStatus`、`shouldShowBackupReminder` 与 7 天阈值常量；用固定时间测试覆盖从未导出、7 天内、超过 7 天、导出后修改与开关关闭。
- [x] 1.3 在 `src/shared/constants.ts` 增加最近密码库上限 5 等非敏感常量，并确认无敏感字段进入 settings 类型与 schema。

## 2. 主进程 SettingsService

- [x] 2.1 实现 `SettingsService` 的加载：首次运行默认值、逐字段容错、未知字段丢弃、整体损坏时重命名为 `settings.json.corrupt-<时间戳>`；用临时目录测试上述四种情况。
- [x] 2.2 实现原子保存与 `update`：只允许可编辑字段，写入临时文件后 rename，失败返回 `E_SAVE_FAILED` 且内存与磁盘保持不变；用测试模拟写入失败并断言旧文件内容。
- [x] 2.3 实现最近密码库记录、去重、移动到首位、上限 5、`isRecentVaultPath` 与 `forgetRecentVault`；用测试覆盖 Windows 大小写路径去重、超限与移除。
- [x] 2.4 实现安装版与便携版设置路径解析（`PORTABLE_EXECUTABLE_DIR` 优先），并用测试验证两种路径且不写入敏感字段。

## 3. IPC、启动信息与路径授权

- [x] 3.1 注册 `settings:get`、`settings:update` 与新增 `settings:forget-recent` handler，主进程二次校验入参；用 handler 测试覆盖合法读取、局部更新、非法字段与移除不存在路径。
- [x] 3.2 让 `app:bootstrap` 返回真实设置与最近密码库，并在应用启动时先加载设置再注册 IPC 与创建窗口；用 handler/preload 测试确认不再返回固定默认值。
- [x] 3.3 在 `vault:create` 与 `vault:open` 成功后记录最近密码库，并允许 `vault:open` 接受最近列表中的路径；用 handler 测试覆盖记录时序、最近路径打开与任意路径拒绝。
- [x] 3.4 同步新增通道的 5 处契约（常量、IPC 类型、preload、主进程、契约测试），并验证 preload 仍不暴露 Node/ipcRenderer。

## 4. 渲染层设置状态、主题与最近密码库

- [x] 4.1 新增 `settings-store` 并在 `SessionBridge` bootstrap 时写入设置；`App.tsx` 按 `light` / `system` 应用主题（不提供深色）；用 store 与 App 组件测试覆盖加载与切换。
- [x] 4.2 欢迎页展示最近密码库列表，支持直接打开、在文件缺失时提示并移除记录；用组件测试覆盖列表渲染、成功打开跳转、失败提示与移除调用。
- [x] 4.3 实现启动时打开上次密码库：条件满足时自动打开并进入锁定页，失败回退欢迎页显示固定提示；用 SessionBridge 测试覆盖成功、失败与开关关闭。

## 5. 设置页与密码库安全设置

- [x] 5.1 设置页新增应用设置区块：主题（浅色/跟随系统）、启动时打开上次密码库、备份提醒开关；变更立即调用 `settings:update`，失败保留旧值并提示；用组件测试覆盖三个控件与失败回滚。
- [x] 5.2 设置页新增密码库安全设置：自动锁定与剪贴板清除时长选择、“从不”风险提示、锁定态不可编辑；用组件测试验证选项、提示与保存调用。
- [x] 5.3 主进程 `SessionService` 在保存成功后同步自动锁定时间并重启计时器，剪贴板后续复制读取新时长且不取消已安排任务；用会话与剪贴板测试覆盖立即生效、改为从不与已安排任务保持。

## 6. 备份提醒与状态展示

- [x] 6.1 首页按共享规则显示备份提醒条，提供“去导出”（打开既有 TransferDialog）与会话内关闭；用组件测试覆盖显示条件、关闭后隐藏、开关关闭与不修改 `lastExportedAt`。
- [x] 6.2 设置页展示最近导出时间、最近修改时间与未备份状态，从未导出显示固定文案且不含敏感字段；用组件测试覆盖未备份、已备份与从未导出三种状态。

## 7. 文档与集成验证

- [x] 7.1 更新 `docs/ARCHITECTURE.md` 的设置持久化、最近密码库、启动行为、备份提醒与密码库设置边界，并核对与代码一致。
- [x] 7.2 运行 `npm run dev` 实际走查：修改应用设置并重启验证持久化、从最近列表打开、启动自动打开上次库、首页提醒与关闭、密码库设置即时生效，记录真实结果。
- [x] 7.3 运行 `npm run verify`（typecheck、lint、format:check、test、openspec validate），记录测试文件与用例数量。

## Workflow follow-up

- 完成实现与验证后，按项目流程同步主 specs 并归档本变更。
