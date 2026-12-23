# Tasks

## 1. 共享快捷操作规则

- [x] 1.1 新增 `src/shared/credential-actions.ts`，实现可打开网址、详情复制字段、卡片复制字段与快捷登录资格；用单元测试覆盖六类字段映射、邮箱标签、空值过滤、卡号不进卡片和非法网址。
- [x] 1.2 新增 `src/shared/schemas/actions.ts` 的复制与打开网站入参 schema，并扩展 `E_OPEN_URL_FAILED` 错误码与 `ClipboardClearedEvent.cleared`；用 schema 测试验证空值、超长值与非法 kind 被拒绝，错误文案不含敏感信息。

## 2. 主进程剪贴板服务

- [x] 2.1 实现 `ClipboardService`：写入、SHA-256 记录、单计时器、到期仅清理未替换内容、新复制重置计时、`dispose` 清理；用注入 adapter 的单元测试覆盖成功、替换、失败与计时取消。
- [x] 2.2 注册 `clipboard:copy`、`clipboard:clear` 与 `shell:open-url` handler：zod 二次校验、锁定状态拒绝、URL 再次规范化、`shell.openExternal` 失败映射；用 handler 测试验证 `E_LOCKED`、`E_INVALID_INPUT`、`E_INVALID_URL`、`E_OPEN_URL_FAILED` 与成功返回。
- [x] 2.3 在锁定事件、`vault:close` 和 `before-quit` 中触发 `clearIfOwned`/`dispose`，并通过 `clipboard:cleared { kind, cleared }` 广播结果；用测试验证锁定与关闭会清理、已替换内容不清除、失败时 `cleared=false`。

## 3. 渲染进程快捷操作

- [x] 3.1 在 `App.tsx` 增加 Ant Design App 上下文与 `ClipboardNotifier`，订阅清除事件；用组件测试验证清除成功与失败提示，且文案不含复制值。
- [x] 3.2 改造凭据详情：按类型显示复制按钮、打开网站、快捷登录与固定反馈，成功后调用 `markCredentialUsed`；用组件测试验证空字段无入口、卡号仅详情、快捷登录只复制用户名、失败不更新最近使用。
- [x] 3.3 改造首页卡片：增加打开网站与更多菜单、阻止卡片跳转、多项无默认项时先选择账号项；用组件测试验证卡片不显示秘密、不提供复制卡号、操作不导航、选择后执行正确字段。

## 4. 文档与集成验证

- [x] 4.1 更新 `docs/ARCHITECTURE.md` 的详情/卡片快捷操作、剪贴板服务与锁定期清理边界，并核对描述与代码一致。
- [x] 4.2 运行 `npm run dev` 实际走查：详情与卡片复制账号/密码/PIN、卡号仅详情、打开网站、快捷登录、复制后锁定清理剪贴板、最近使用更新与失败提示，记录真实结果。
- [x] 4.3 运行 `npm run verify`（typecheck、lint、format:check、test、openspec validate），记录测试文件与用例数量。

## Workflow follow-up

- 完成实现与验证后，按项目流程同步主 specs 并归档本变更。
