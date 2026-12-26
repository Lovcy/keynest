# Proposal

## Why

2.0 需要内置密码生成器。用户新建或修改凭据时经常需要就地生成高强度密码，而不是自己编一个弱密码；当前仓库 `src/` 中没有任何生成器实现（无 generator 相关模块、无对应 IPC 通道），用户只能借助外部工具，既不方便也无法保证随机源质量。补齐 Free 版基础生成器，同时为后续「安全检测」的弱密码修复入口提供“一键换新密码”的能力。

## What Changes

- 新增 `src/shared/password-generator.ts`：纯函数生成器，字符集、长度、排除易混淆字符等规则全部可单测，随机源以参数注入。
- 新增 IPC 通道 `password:generate`：主进程用 Node 官方 `crypto.randomInt` 提供无偏随机源，渲染进程不接触随机数实现。
- 凭据表单密码框旁新增「生成」入口与生成器面板：显示结果、重新生成、复制、填入当前账号项。
- 生成器不写库、不自动保存、不落日志；复制复用既有剪贴板自动清除链路。
- 不改变 payload schema（无新增字段），不触碰 KDF、AEAD、密钥层级、AAD、nonce 规则与容器格式。

## Capabilities

### New Capabilities

- `password-generator`: 定义本地密码生成的字符集、长度与选项约束、随机源要求、结果处理，以及在凭据表单中的使用边界。

### Modified Capabilities

（无）

## Impact

- 新增：`src/shared/password-generator.ts`、`src/renderer/src/components/credentials/PasswordGeneratorPanel.tsx`、`src/test/unit/shared/password-generator.test.ts`、生成器面板组件测试。
- 修改：`src/shared/ipc-channels.ts`、`src/shared/types/ipc.ts`、`src/preload/index.ts`、`src/preload/index.d.ts`、`src/main/ipc/handlers.ts`（新增 generator handler）、IPC 契约测试、`src/renderer/src/components/credentials/CredentialFormDrawer.tsx`。
- 无新依赖；无 payload/schema 变更；无加密参数与容器格式变更。