# Tasks

## 1. 检测纯函数（shared）

- [x] 1.1 在 `src/shared/security-audit.ts` 定义 `SecurityRiskKind`、`SecurityRisk`、`SecurityAuditReport`、弱密码长度常量（12）、长期未更新天数常量（180）与 `auditPayload(payload, now)` 纯函数（弱密码/重复/长期未更新/资料不完整四项规则，银行卡 PIN 只做空值判定），验证 `npm run typecheck` 通过
- [x] 1.2 新增 `src/test/unit/shared/security-audit.test.ts`，覆盖弱密码（11 位/12 位/纯数字/纯字母/空密码/银行卡 PIN）、重复密码（跨凭据/同凭据/空密码/PIN）、长期未更新（179/180 天/未来时间/PIN）、资料不完整（无账号项/缺用户名/空密码/空网址/空 PIN）、分类计数、同一项命中多类型、空库，验证 `npm run test -- src/test/unit/shared/security-audit.test.ts` 通过

## 2. 安全中心页面

- [x] 2.1 新增 `src/renderer/src/routes/SecurityAuditPage.tsx`：按风险类型分组显示数量与风险项列表、空态、行虚拟化、点击跳转凭据详情，验证 `npm run typecheck` 通过
- [x] 2.2 在 `src/renderer/src/App.tsx` 注册 `/vault/security` 路由，在 `src/renderer/src/components/layout/VaultShell.tsx` 增加侧边栏入口，验证 `npm run typecheck` 通过
- [x] 2.3 新增 `src/test/unit/renderer/security-audit-page.test.tsx`，覆盖分类计数展示、空态、点击风险项跳转、不显示评分或等级、大量风险项可滚动，验证该测试文件通过

## 3. 安全断言与回归

- [x] 3.1 新增静态扫描断言：`security-audit.ts` 与 `SecurityAuditPage.tsx` 不含网络请求、logger、评分/等级计算，验证对应测试文件通过
- [x] 3.2 回归 `credential-management`/`credential-search`/`home-page` 测试，验证 `npm run test` 全绿

## 4. 文档与门禁

- [x] 4.1 更新 `docs/ARCHITECTURE.md`（目录树新增 `security-audit.ts` 与安全中心页面、路由与侧边栏、运行时链路）与 `TECHNICAL_DESIGN.md`（安全检测章节：四项规则、PIN 口径、不评分、完全本地），验证 `npm run format:check` 通过
- [x] 4.2 运行 `npm run verify` 全绿并记录结果（typecheck + lint + format + test + openspec validate）

## Workflow follow-up

- 用户确认后使用 `/openspec-archive-change` 归档本变更，并同步主 specs。