# Proposal

## Why

2.0 的 P1 需要「安全中心」：用户需要知道自己的密码库有哪些明显风险（弱密码、重复使用、长期未更新、资料不完整），并能就地修复。当前仓库没有任何安全检测实现（`src/` 中无 audit/security 相关模块），凭据数量上来后只能逐条人工检查，不可行。检测必须完全本地完成，不能把密码发送到任何第三方。

## What Changes

- 新增 `src/shared/security-audit.ts` 纯函数：对 payload 做四项本地检测，返回风险项与分类计数。
- 新增 `SecurityAuditPage` 路由 `/vault/security` 与侧边栏入口。
- 风险项提供修复入口，跳转到对应凭据详情。
- 只列风险项与数量，不评分、不分高/中/低。
- 不新增 IPC 通道、不改 payload schema、不写日志、不联网。

## Capabilities

### New Capabilities

- `security-audit`: 定义本地安全检测的规则、风险分类、计数与展示边界。

### Modified Capabilities

（无）

## Impact

- 新增：`src/shared/security-audit.ts`、`src/renderer/src/routes/SecurityAuditPage.tsx`、`src/test/unit/shared/security-audit.test.ts`、`src/test/unit/renderer/security-audit-page.test.tsx`。
- 修改：`src/renderer/src/App.tsx`（新增路由）、`src/renderer/src/components/layout/VaultShell.tsx`（侧边栏入口）。
- 无新依赖；无 payload/schema/IPC 变更；不触碰 KDF、AEAD、密钥层级、AAD、nonce 与容器格式。