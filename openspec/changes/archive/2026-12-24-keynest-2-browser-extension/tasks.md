# Tasks

## 1. 构建脚手架

- [x] 1.1 新增 `@types/chrome` devDependency（仅类型，无运行时影响），并验证 `npm install` 后 `chrome.runtime.connectNative` 有类型提示
- [x] 1.2 新增 `tsconfig.extension.json`（`lib: ["ES2022","DOM","DOM.Iterable"]`、`types: ["chrome"]`、`include: ["extension/**/*.ts"]`、`paths: { "@shared/*": ["src/shared/*"] }`），并把它加入 `npm run typecheck`；验证 `npm run typecheck` 通过
- [x] 1.3 新增 `vite.extension.config.ts`（入口 `extension/popup.html` 与 `extension/content.ts`，`outDir: 'dist-extension'`，`publicDir: 'extension/public'`，`target: 'chrome114'`，`@shared` 别名）与 `npm run build:extension`；验证 `npm run build:extension` 后 `dist-extension/manifest.json`、`dist-extension/popup.html`、`dist-extension/content.js` 均存在
- [x] 1.4 新增 `extension/public/manifest.json`（`manifest_version: 3`、`permissions: ["nativeMessaging","scripting"]`、`host_permissions: ["http://*/*","https://*/*"]`、`action.default_popup: "popup.html"`、无 `content_scripts`、无 `externally_connectable`）；验证 `node -e` 读取该文件并断言上述字段

## 2. 扩展 ID 与白名单

- [x] 2.1 新增 `scripts/extension-id.mjs`（`--generate` 用 `node:crypto` 生成 RSA-2048 密钥对，导出 SPKI DER 公钥并打印 manifest `key` 与扩展 ID；默认模式读取 `extension/public/manifest.json` 的 `key` 打印 ID）；验证 `node scripts/extension-id.mjs --generate` 输出的 ID 为 32 位 `a`–`p` 字符，且默认模式输出与之一致
- [x] 2.2 把生成的 `key` 写入 `extension/public/manifest.json`，把 `chrome-extension://<扩展 ID>` 写入 `src/shared/constants.ts` 的 `BRIDGE_ALLOWED_ORIGINS`；验证 `node scripts/extension-id.mjs` 输出的 ID 与常量中的 ID 完全相同
- [x] 2.3 新增契约测试 `src/test/unit/shared/extension-manifest.test.ts`（断言 `manifest_version === 3`、`permissions` 深等于 `['nativeMessaging','scripting']`、`host_permissions` 深等于 `['http://*/*','https://*/*']`、不存在 `content_scripts` 与 `externally_connectable`、由 `key` 推导的 ID 与 `BRIDGE_ALLOWED_ORIGINS` 一致）；验证 `npm run test -- src/test/unit/shared/extension-manifest.test.ts` 通过
- [x] 2.4 更新 `src/test/unit/main/native-manifest.test.ts` 中「默认 allowed_origins 为空数组」的断言以匹配新的非空白名单；验证 `npm run test -- src/test/unit/main/native-manifest.test.ts` 通过

## 3. 字段定位与填充

- [x] 3.1 新增 `extension/lib/fill-fields.ts`（`findFillTargets` 与 `applyFill`：可见性过滤、`autocomplete` 优先、原生 value setter、派发 `input`/`change`、不提交表单）；验证 `npm run typecheck` 通过且无 `any`
- [x] 3.2 新增 `src/test/unit/extension/fill-fields.test.ts`（标准登录表单、`autocomplete` 优先、只有密码框、多个密码框取第一个可见、无密码框返回 null、React 受控输入 `onChange` 被触发、不派发 `submit`）；验证 `npm run test -- src/test/unit/extension/fill-fields.test.ts` 通过

## 4. 原生消息客户端

- [x] 4.1 新增 `extension/lib/bridge-client.ts`（惰性 `connectNative(BRIDGE_MANIFEST_NAME)`、`requestId` 关联、`protocolVersion` 校验、扩展侧超时 `BRIDGE_RESPONSE_TIMEOUT_MS + 3000`、`onDisconnect` 失败、`dispose` 清理）；验证 `npm run typecheck` 通过
- [x] 4.2 新增 `src/test/unit/extension/bridge-client.test.ts`（正常往返、`requestId` 不匹配的响应被丢弃、协议版本不匹配返回 `E_PROTOCOL_VERSION`、超时返回 `E_TIMEOUT`、端口断开返回 `E_APP_NOT_RUNNING`、`dispose` 后不再复用端口）；验证 `npm run test -- src/test/unit/extension/bridge-client.test.ts` 通过

## 5. content script

- [x] 5.1 新增 `extension/content.ts`（`Symbol.for` 幂等注入标记、只接受 `{ type: 'KEYNEST_FILL' }` 消息、回 `{ ok, reason }`）；验证 `npm run build:extension` 后 `dist-extension/content.js` 存在且不包含 `import` 语句
- [x] 5.2 新增 `src/test/unit/extension/content.test.ts`（重复注入只注册一次监听、`NO_PASSWORD_FIELD` 分支、`FILL_FAILED` 分支、成功分支、忽略非 `KEYNEST_FILL` 消息）；验证 `npm run test -- src/test/unit/extension/content.test.ts` 通过

## 6. popup

- [x] 6.1 新增 `extension/lib/tab-target.ts`（`pickTargetTab`：活动 http(s) 标签页优先，否则取第一个 http(s)，无则返回 null）；验证 `npm run typecheck` 通过
- [x] 6.2 新增 `src/test/unit/extension/tab-target.test.ts`（活动标签页优先、回退到第一个 http(s)、无 http(s) 返回 null、扩展自身页面被跳过）；验证 `npm run test -- src/test/unit/extension/tab-target.test.ts` 通过
- [x] 6.3 新增 `extension/lib/popup-view.ts`（渲染匹配列表：凭据名称、类型、用户名、账号项数量；空状态；错误文案取自 `ERROR_MESSAGES`；确认前不发送 `GET_FILL_DATA`）；验证 `npm run typecheck` 通过
- [x] 6.4 新增 `src/test/unit/extension/popup-view.test.ts`（列表不含密码/PIN/卡号/备注、空状态文案、`E_LOCKED`/`E_APP_NOT_RUNNING`/`E_TIMEOUT`/`E_PROTOCOL_VERSION` 文案、点击后确认前未调用 `GET_FILL_DATA`、确认后才调用）；验证 `npm run test -- src/test/unit/extension/popup-view.test.ts` 通过
- [x] 6.5 新增 `extension/popup.html`、`extension/popup.ts`、`extension/style.css`（非 http(s) 固定提示、连接 host、注入 content script、`chrome.tabs.sendMessage` 填充、结果提示、popup 关闭清理）；验证 `npm run build:extension` 成功，且 `npm run test:e2e:extension` 通过

## 7. 文档

- [x] 7.1 新增 `docs/BROWSER_EXTENSION.md`（安装方式、权限清单与「为什么是全站点主机权限」、使用步骤、最低浏览器版本、已知限制：跨域 iframe 不支持、无图标、不发布商店）；验证文档中出现的命令与 `package.json` 脚本一致
- [x] 7.2 更新 `docs/BROWSER_BRIDGE.md` 的白名单说明（从空数组改为正式扩展 ID）；验证文档与 `src/shared/constants.ts` 中的 `BRIDGE_ALLOWED_ORIGINS` 一致

## 8. 自动化 E2E

- [x] 8.1 验证 `dist/win-unpacked/keynest.exe --user-data-dir=<临时目录>` 是否生效（启动后检查该目录下是否生成 `settings.json`）；若不生效，按 design.md「Open Questions」的回退方案在 `src/main/index.ts` 的 E2E 分支同时接受 `PW_E2E_USER_DATA_DIR`，并验证临时目录被使用
- [x] 8.2 新增 `playwright.extension.config.ts`（`testDir: './src/test/e2e-extension'`、`workers: 1`、`fullyParallel: false`）与 `src/test/e2e-extension/extension.spec.ts`（启动打包应用、创建密码库与凭据、启动本地 HTTP 登录页、加载扩展、查询、确认、断言页面输入框被填充）；验证 `npx playwright test --config playwright.extension.config.ts` 通过
- [x] 8.3 在 E2E 收尾清理中关闭浏览器与应用、`reg delete` 两个 Native Messaging 注册表项、删除临时目录；验证 E2E 结束后 `reg query` 两个键均不存在
- [x] 8.4 新增 `npm run test:e2e:extension`（`npm run build` + `npm run build:extension` + `npx electron-builder --win --dir` + `playwright test --config playwright.extension.config.ts`）；验证该脚本端到端跑通

## 9. 收口验证

- [x] 9.1 运行 `npm run verify`；验证 typecheck、lint、format、test、openspec validate 全部通过
- [x] 9.2 运行 `npm run dist`；验证退出码为 0 且 `dist/KeyNest-Setup-*.exe` 生成

## Workflow follow-up

- 用户确认后归档本变更（`/openspec-archive-change keynest-2-browser-extension`），归档会同步主 specs。
- 归档后提交代码。