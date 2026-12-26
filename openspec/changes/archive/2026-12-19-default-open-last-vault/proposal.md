# Proposal

## Why

应用已支持「启动时打开上次密码库」，但该开关默认关闭，且旧版设置文件已持久化为关闭，导致用户每次启动都要停留在欢迎页，先选择密码库文件再输入主密码。用户希望启动后直接进入上次密码库的解锁页，只输入主密码即可打开。

## What Changes

- 将 `openLastVaultOnStart` 的默认值改为开启；设置页保留开关，用户仍可主动关闭。
- 对已有 `settings.json` 做一次性迁移：把旧默认值「关闭」视为未设置并改为开启；迁移后用户手动关闭的选择在后续启动中保持。
- 上次密码库文件缺失、损坏或无法读取时，启动流程从「停留欢迎页」改为进入「打开密码库」页，并显示固定提示，等待用户重新选择文件。
- 启动自动打开成功后的锁定页显示当前密码库文件名，便于用户确认。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `app-settings`: 修改「启动时打开上次密码库」的默认值、失败回退页面，并新增设置默认值一次性迁移要求。

## Impact

- `src/shared/constants.ts`：默认设置。
- `src/main/services/settings.ts`：读取、迁移与持久化 `settings.json`。
- `src/renderer/src/components/SessionBridge.tsx`、`src/renderer/src/routes/EntryRedirect.tsx`、`OpenVaultPage.tsx`、`LockedScreen.tsx`：启动路由与提示。
- `src/renderer/src/stores/session-store.ts`：启动回退标记。
- 单元测试：settings 服务、SessionBridge、相关页面。
- 不改变 `.vault` 格式、加解密、IPC 契约或安全边界；不自动解锁、不记住主密码。
