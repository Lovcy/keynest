# Proposal

## Why

扩展 popup 的「保存到钥匣」表单目前不做任何前端校验，用户漏填名称、用户名为空、网址格式错误或标签超限时仍会发送 `SAVE_CREDENTIAL`，只能收到主进程返回的通用错误「桥接消息格式不正确」，无法知道是哪个字段出了问题，也容易误以为桥接通道故障。提交前在扩展侧按主进程同一套规则校验并给出字段级中文提示，可以让用户在 popup 内直接修正。

## What Changes

- 扩展新增保存表单校验纯函数：按 `saveCredentialPayloadSchema` 与 `normalizeOptionalUrl` 的同一套规则校验名称、用户名、密码、网站链接与标签，返回字段级固定中文提示。
- popup 提交保存表单前先校验：存在错误时不发送 `SAVE_CREDENTIAL`，在对应字段下方显示提示，并保留用户已输入的内容。
- 校验通过后清除旧提示再发送 `SAVE_CREDENTIAL`；主进程的 zod 二次校验保持不变，仍作为最终防线。
- 更新 `docs/BROWSER_EXTENSION.md` 的保存流程说明，补充提交前校验与提示文案。
- 不改变桥接协议、主进程、桌面端界面与扩展权限；不新增依赖。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `browser-extension`: 保存表单新增提交前字段校验要求：不合法时不发送 `SAVE_CREDENTIAL`，在对应字段下显示固定中文提示，并保留已输入内容。

## Impact

- 扩展：`extension/lib/save-validation.ts`（新增）、`extension/lib/popup-view.ts`、`extension/lib/popup-controller.ts`、`extension/style.css`
- 测试：`src/test/unit/extension/save-validation.test.ts`（新增）、`src/test/unit/extension/popup-view.test.ts`、`src/test/unit/extension/popup-controller.test.ts`、`src/test/unit/extension/extension-safety.test.ts`
- 文档：`docs/BROWSER_EXTENSION.md`
