# Tasks

## 1. 默认设置与一次性迁移

- [x] 1.1 把 `DEFAULT_APP_SETTINGS.openLastVaultOnStart` 改为开启，并更新相关 schema/默认值断言，运行 `npm run test -- src/test/unit/shared/settings-schemas.test.ts` 通过
- [x] 1.2 在 `SettingsService` 中写入内部 `settingsVersion`（当前为 2），旧版本或缺失版本时把 `openLastVaultOnStart` 迁移为开启并原子写回；补单元测试覆盖首次运行、旧设置迁移、迁移后尊重关闭、迁移写盘失败不阻塞启动，运行 `npm run test -- src/test/unit/main/settings-service.test.ts` 通过

## 2. 启动路由与页面

- [x] 2.1 在会话 store 增加启动回退标记；`SessionBridge` 自动打开失败时设置标记与固定提示，`EntryRedirect` 在 welcome 状态跳转“打开密码库”页；补测试覆盖成功、失败、无历史密码库、设置关闭，运行 `npm run test -- src/test/unit/renderer/session-bridge.test.ts` 通过
- [x] 2.2 `OpenVaultPage` 展示启动失败提示，`LockedScreen` 在未解锁时显示密码库文件名；补组件测试断言提示与文件名显示，运行对应 renderer 测试通过
- [x] 2.3 更新受影响的既有测试（settings 默认值、bootstrap、欢迎页）使断言与新默认行为一致，运行 `npm run test` 通过

## 3. 集成验证

- [x] 3.1 运行 `npm run verify`（typecheck + lint + format + test + openspec validate）全部通过
- [x] 3.2 运行 `npm run test:e2e`，确认真实 Electron 窗口下启动、解锁与既有流程无回归
- [x] 3.3 实际运行 `npm run dev`（或真实 Electron 启动）确认首次启动进入上次密码库解锁页，文件缺失时进入“打开密码库”页

## Workflow follow-up

- 用户确认后归档变更并同步主 specs。
