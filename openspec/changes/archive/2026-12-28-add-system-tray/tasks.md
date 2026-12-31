# Tasks

## 1. 共享层与设置

- [x] 1.1 `src/shared/types/settings.ts` 新增 `closeToTray: boolean`
- [x] 1.2 `src/shared/constants.ts` 的 `DEFAULT_APP_SETTINGS` 取 `true`
- [x] 1.3 `src/shared/schemas/settings.ts` 同步 `appSettingsSchema`、`appSettingsFieldSchemas` 与 `settingsPatchSchema`
- [x] 1.4 `src/main/services/settings.ts` 的 `SETTINGS_FIELDS` 加入 `closeToTray`，不提升 `SETTINGS_VERSION`
- [x] 1.5 设置容错测试：缺字段、类型错误、`null`、持久化往返、未知字段不误判损坏

## 2. 托盘服务

- [x] 2.1 新增 `src/main/tray.ts`，导出 `buildTrayMenu`、`resolveTrayTooltip` 两个纯函数
- [x] 2.2 导出 `resolveCloseAction({ quitting, closeToTray })` 纯函数
- [x] 2.3 实现 `TrayService`（`start` / `refresh` / `dispose`），Electron 的 `Tray` / `Menu` 通过接口注入
- [x] 2.4 菜单状态矩阵、提示文案与关闭决策的单元测试
- [x] 2.5 `TrayService` 生命周期、幂等销毁、构造失败的单元测试

## 3. 主进程装配

- [x] 3.1 `src/main/index.ts` 引入窗口单例 `ensureMainWindow` / `showMainWindow`
- [x] 3.2 关闭拦截注册在窗口创建处，按 `resolveCloseAction` 决定隐藏或销毁
- [x] 3.3 托盘装配，失败降级并记录 `tray.started` / `tray.failed`
- [x] 3.4 `second-instance` 与 `activate` 改走 `showMainWindow`
- [x] 3.5 `SESSION_EVENTS.locked` 订阅刷新托盘
- [x] 3.6 两条退出路径都 dispose 托盘

## 4. IPC 与界面

- [x] 4.1 `registerIpcHandlers` 增加可选 `onSessionChange`，在 `vault:create/open/unlock/lock/close` 成功后通知
- [x] 4.2 `SettingsPage.tsx` 新增「关闭窗口时最小化到托盘」开关与说明文案
- [x] 4.3 设置页组件测试：默认开启、切换后立即保存

## 5. 验证

- [x] 5.1 E2E：默认隐藏到托盘、关闭开关后退出、设置持久化、隐藏不丢未保存修改
- [x] 5.2 `npm run verify` 全绿
- [x] 5.3 `npm run test:e2e` 全绿
- [ ] 5.4 人工实测：托盘图标可见与右键菜单、隐藏期间自动锁定、休眠与锁屏、二次启动唤回、托盘退出清剪贴板

## 6. 收尾

- [x] 6.1 `docs/features/system-tray/` 五份文档
- [x] 6.2 `AGENTS.md` 与路线图进度同步
- [ ] 6.3 用户确认验收
