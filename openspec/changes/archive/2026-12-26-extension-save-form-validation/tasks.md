# Tasks

## 1. 校验纯函数与单元测试

- [x] 1.1 新增 `extension/lib/save-validation.ts`：导出 `SaveField`、`SaveFormErrors`、`SAVE_FIELD_ERRORS` 与 `validateSaveForm(values)`，规则与 `saveCredentialPayloadSchema`、`normalizeOptionalUrl` 一致，验证 `npm run typecheck` 通过
- [x] 1.2 新增 `src/test/unit/extension/save-validation.test.ts` 覆盖名称/用户名/密码/链接/标签的边界值与固定文案（空、超长、非法协议、内嵌凭据、空链接、20/21 个标签、32/33 字符标签、多字段同时出错），验证 `npm run test -- src/test/unit/extension/save-validation.test.ts` 通过
- [x] 1.3 在 `src/test/unit/extension/extension-safety.test.ts` 的扩展源文件清单加入 `extension/lib/save-validation.ts`，验证 `npm run test -- src/test/unit/extension/extension-safety.test.ts` 通过

## 2. popup 视图与控制器接入

- [x] 2.1 在 `extension/lib/popup-view.ts` 为每个保存字段预留 `data-testid="save-error-<field>"` 提示元素，新增 `showSaveErrors(errors)` 写入提示并设置 `aria-invalid`，验证 `npm run test -- src/test/unit/extension/popup-view.test.ts` 覆盖提示渲染、清空与保留输入值
- [x] 2.2 在 `extension/lib/popup-controller.ts` 的 `submitSave` 中先校验：有错误时调用 `showSaveErrors` 且不发送 `SAVE_CREDENTIAL`，通过时清空旧提示再发送，验证 `npm run test -- src/test/unit/extension/popup-controller.test.ts` 覆盖空名称/空用户名不发送请求、字段提示显示、修正后再次提交成功
- [x] 2.3 在 `extension/style.css` 增加字段错误提示样式，验证 `npm run build:extension` 构建成功

## 3. 文档与验证

- [x] 3.1 更新 `docs/BROWSER_EXTENSION.md` §3「保存到钥匣」补充提交前校验规则与提示文案，验证文档内容与 `SAVE_FIELD_ERRORS` 一致
- [x] 3.2 执行 `npm run verify` 全部通过

## Workflow follow-up

- 用户确认并完成验收后，使用 `/openspec-archive-change` 归档本变更并同步主 specs。
