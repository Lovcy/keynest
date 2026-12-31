# Proposal

## Why

页面内填充目前是「聚焦密码框 → 出现「钥匣 · N」小入口 → 再点一次入口 → 才看到候选列表」两步操作，与浏览器原生密码下拉相比多一次点击；触发范围也只限密码框，用户先填账号时得不到任何提示。

## What Changes

- **BREAKING（交互）**：移除页面内「钥匣 · N」入口这一中间步骤。账号（用户名/邮箱）输入框或密码输入框被聚焦时，若当前站点存在匹配凭据，直接在字段侧边显示候选列表。
- 触发范围从「仅密码输入框」扩大到「登录表单的账号输入框与密码输入框」，判定复用 `fill-fields` 的字段定位规则，不新增启发式。
- 候选列表使用紧凑固定宽度（280px）贴在字段右侧；右侧空间不足时依次改为左侧、上方、最后才是下方，避免与浏览器原生密码下拉重叠。
- 列表内容仍只有凭据名与用户名（多账号凭据每项一行），**永不展示密码**；密码只在用户点选某一行后经桥接取用并直接写入输入框。
- 点选后只写入账号与密码，不提交表单、不模拟回车、不点击任何按钮。
- 当前站点无匹配凭据、桌面端未运行、或密码库处于锁定状态时，页面内不出现任何入口、提示或浮层。
- 同一输入框重复点击时若列表已收起，可再次唤出；点击浮层外部或按 Esc 关闭。
- 候选列表顶部新增品牌头部：应用图标、「钥匣 · KeyNest」名称与当前站点的账号数量，并以应用主题色（香槟金 `#B98743`，取自 `src/renderer/src/theme/tokens.ts`）作为唯一强调色，与桌面端视觉一致。

## Capabilities

### New Capabilities

- `browser-inline-fill`: 页面内候选列表的触发条件、展示内容、定位与点选填充行为。

### Modified Capabilities

无。`openspec/specs/` 下目前只有 `app-theme`、`app-tray`、`vault-library`；智能填充增量的增量规格当时只存在于归档变更 `2026-12-28-add-smart-autofill`，未同步进主规格，本次不一并补齐。

## Impact

- 扩展：`extension/lib/content-script.ts`（触发字段判定、直接展示列表、移除锁定提示）、`extension/lib/inline-prompt.ts`（移除 `entry` 状态与 `showEntry`、改为下方等宽定位）。
- 共享层 / 主进程 / preload / IPC：无改动。桥接协议版本不变。
- 数据模型：`.vault` 容器、`VaultPayload`、`settings.json` 均不变。
- 依赖：无新增依赖。
- 测试：`src/test/unit/extension/inline-fill-trigger.test.ts`、`inline-prompt.test.ts` 需随交互改造更新；`extension-safety.test.ts` 补充「浮层不含密码」断言。
- 文档：`docs/features/smart-autofill/` 下的需求与设计需同步。

## Out of Scope

- 密码更新检测。
- 自动填充与自动提交。
- iframe 内填充。
- 键盘上下键选择候选、快捷键唤起浮层。
- 页面内保存新凭据（仍走 popup）。
