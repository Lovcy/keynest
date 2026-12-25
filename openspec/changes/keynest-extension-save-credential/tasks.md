# Tasks

## 1. 共享层：协议、错误码与合并规划器

- [x] 1.1 在 `src/shared/error-codes.ts` 新增 `E_ACCOUNT_EXISTS` 与 `E_APP_BUSY` 及固定文案，验证 `npm run test -- src/test/unit/shared/error-codes.test.ts` 通过（无该文件则为新增断言）
- [x] 1.2 在 `src/shared/types/bridge.ts` 新增 `SAVE_CREDENTIAL` 类型、`SaveCredentialPayload` 与 `SaveCredentialResult`，验证 `npm run typecheck` 通过
- [x] 1.3 在 `src/shared/schemas/bridge.ts` 新增严格 payload schema（名称、类型、用户名、密码必填，URL 与标签可选，禁止未知字段），验证 `npm run test -- src/test/unit/shared/bridge-protocol.test.ts` 覆盖缺少必填字段与未知字段
- [x] 1.4 新增 `src/shared/browser-save.ts` 纯函数 `planBrowserSave`（复用已导出的 `normalizeAccountKey`，并把 `src/shared/merge.ts` 中未导出的 `credentialConflictKey` 导出后复用；URL 为空时退化为名称 + 账号键），验证 `npm run test -- src/test/unit/shared/browser-save.test.ts` 覆盖新建、合并、重复、空 URL、同名不同大小写标签
- [x] 1.5 执行 `npm run verify` 确认本组改动全绿

## 2. 主进程桥接：写消息分发与异步化

- [x] 2.1 把 `BridgeServer.handle` 签名改为可返回 `Promise<BridgeResponse>`，`socket.on('data')` 逐帧 `await`，验证 `npm run test -- src/test/unit/main/bridge-server.test.ts` 覆盖异步响应与响应顺序
- [x] 2.2 在 `src/main/services/browser-bridge.ts` 注册 `SAVE_CREDENTIAL` 分发：锁定门禁、payload 校验、限流，验证 `npm run test -- src/test/unit/main/browser-bridge.test.ts` 覆盖锁定拒绝写入、非法 payload、限流
- [x] 2.3 实现委派：主进程向界面转发保存请求，维护 `pending` 映射与 5 秒超时，锁定或关闭时清空 pending，验证 `npm run test -- src/test/unit/main/browser-bridge.test.ts` 覆盖界面不可达返回 `E_APP_BUSY`、超时返回 `E_TIMEOUT`、锁定立即失败
- [x] 2.4 确认 `SAVE_CREDENTIAL` 的 payload 不进入日志白名单，验证 `npm run test -- src/test/unit/main/bridge-safety.test.ts` 覆盖保存链路日志不含用户名/密码/URL
- [x] 2.5 执行 `npm run verify` 确认本组改动全绿

## 3. 主进程 ↔ 界面 IPC 契约

- [x] 3.1 在 `src/shared/ipc-channels.ts` 新增 `browserSaveRequest` 事件与 `browserSaveReply` 通道，验证 `npm run typecheck` 通过
- [x] 3.2 在 `src/preload/index.ts` 与 `src/preload/index.d.ts` 暴露保存请求订阅与回执方法，验证 `npm run test -- src/test/unit/framework/ipc-contract.test.ts` 通过（通道常量、IPC 类型、preload、主进程 handler、契约测试五处同步）
- [x] 3.3 在 `src/main/ipc/index.ts` 注册回执 handler 与事件广播，验证 `npm run test -- src/test/unit/main/browser-bridge.test.ts` 覆盖回执关联与超时清理
- [x] 3.4 执行 `npm run verify` 确认本组改动全绿

## 4. 渲染进程：合并入 store 与回执

- [x] 4.1 在 `src/renderer/src/stores/vault-store.ts` 新增浏览器保存入口：调用 `planBrowserSave`，`created` 走 `addCredential`、`merged` 走 `updateCredential`、`duplicate` 返回冲突，验证 `npm run test -- src/test/unit/renderer/vault-store.test.ts` 覆盖三种分支与标签复用
- [x] 4.2 订阅保存请求事件，处理完成后 `flushVaultSave()` 并回执结果，验证 `npm run test -- src/test/unit/renderer/session-bridge.test.tsx` 覆盖成功、冲突、保存失败与事件期间锁定
- [x] 4.3 确认保存链路不把提交字段写入日志或错误文案，验证 `npm run test -- src/test/unit/renderer/vault-store.test.ts` 覆盖错误只含固定错误码
- [x] 4.4 执行 `npm run verify` 确认本组改动全绿

## 5. 扩展：登录字段捕获与保存表单

- [x] 5.1 新增只读 `GET_TAGS` 桥接消息（协议类型、payload schema、主进程分发），让保存表单能列出既有标签供选择，验证 `npm run test -- src/test/unit/main/browser-bridge.test.ts` 覆盖标签列表、锁定门禁与不含凭据内容
- [x] 5.2 在 `extension/lib/fill-fields.ts` 新增只读的登录字段读取函数（复用既有定位规则，不写入、不派发事件），验证 `npm run test -- src/test/unit/extension/fill-fields.test.tsx` 覆盖标准表单、只有密码框、无密码框与不修改页面
- [x] 5.3 在 `extension/lib/content-script.ts` 新增 `READ_LOGIN_FIELDS` 消息处理，验证 `npm run test -- src/test/unit/extension/content.test.ts` 覆盖捕获返回、无密码框与不修改页面
- [x] 5.4 在 `extension/lib/popup-view.ts` 与 `extension/lib/popup-controller.ts` 新增保存表单（名称、类型、用户名、密码、站点 URL、标签）与预填，密码框默认遮挡，验证 `npm run test -- src/test/unit/extension/popup-view.test.ts` 覆盖表单渲染、标签拆分、密码遮挡与入口
- [x] 5.5 接入 `SAVE_CREDENTIAL` 请求与结果展示（成功、已存在、锁定、超时、保存失败），验证 `npm run test -- src/test/unit/extension/popup-controller.test.ts` 覆盖捕获预填、提交、冲突与取消
- [x] 5.6 确认 popup 关闭时清空表单与捕获内容、不写 `chrome.storage`，验证 `npm run test -- src/test/unit/extension/extension-safety.test.ts` 覆盖无持久化、无日志、无网络请求
- [x] 5.7 执行 `npm run typecheck`（含 `tsconfig.extension.json`）与 `npm run build:extension`，确认扩展可构建

## 6. 文档与安全边界同步

- [x] 6.1 更新 `docs/BROWSER_BRIDGE.md` 协议表与超时说明，验证 `npm run test -- src/test/unit/framework/bridge-docs.test.ts` 覆盖文档列出全部消息类型
- [x] 6.2 更新 `docs/BROWSER_EXTENSION.md` 的权限与已知限制章节，移除「不做从浏览器保存」并记录捕获边界变更，验证 `npm run test -- src/test/unit/framework/bridge-docs.test.ts` 覆盖文档不再声明该限制
- [x] 6.3 在 `AGENTS.md` §1/§2 记录「扩展在用户点击后读取登录表单字段」的已确认例外与「写消息不得在主进程落盘」约束，验证 `npm run test -- src/test/unit/extension/extension-safety.test.ts` 覆盖扩展无持久化、无日志、无网络请求

## 7. 集成验证

- [x] 7.1 扩展 E2E 增加保存链路：创建密码库 → 打开登录页并填入账号 → 点击扩展捕获预填 → 保存 → 断言桌面端出现该凭据 → 再次保存相同用户名断言同名冲突提示，验证 `npm run test:e2e:extension` 通过
- [ ] 7.2 手工验收（需真实 Chrome 与托盘场景）：验证标签选择建议、以及桌面端在托盘运行时保存返回 `E_APP_BUSY` 的提示
- [x] 7.3 执行 `npm run verify` 全部通过，并按 `AGENTS.md` §7 逐项核对完成定义