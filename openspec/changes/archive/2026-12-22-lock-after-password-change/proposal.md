# Proposal: 修改主密码后锁定会话

## Why

当前实现修改主密码成功后继续保持解锁，与“改密后应使用新密码重新进入”的安全预期不一致；用户也可能在旧会话中继续操作而不清楚下次必须使用新密码。

## What Changes

- 修改主密码成功后先短暂显示“主密码已更新”，随后自动锁定当前会话并返回锁定页。
- 锁定页显示一次性提示：“主密码已修改，请使用新主密码解锁”。
- 会话快照增加非敏感 `lockReason`，使主进程锁定并重载渲染进程后仍能识别改密原因。
- 更新设置页说明文案：改密会锁定当前会话，而不是保持解锁。
- 补充主进程、渲染层与 E2E 回归测试。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `vault-session`：修改主密码成功后的会话状态由“保持解锁”改为“短暂提示后锁定并要求使用新密码解锁”。

## Impact

- `src/shared/types/ipc.ts`：会话快照增加 `lockReason`。
- `src/main/services/session.ts`：记录锁定原因，改密成功后延迟锁定。
- `src/renderer/src/stores/session-store.ts`、`src/renderer/src/routes/LockedScreen.tsx`：展示一次性改密提示。
- `src/renderer/src/routes/SettingsPage.tsx`：成功反馈与说明文案。
- 相关单元测试与 E2E；不改变加密算法、文件格式、IPC 参数或凭据数据结构。
