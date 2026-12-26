# Proposal

## Why

本地加密密码库的创建、打开与锁定是 MVP 的地基。没有可靠的 `.vault` 容器、密钥层级、原子落盘和会话锁定，后续的凭据管理、搜索与导入导出都无法建立在可信的数据边界之上。工程框架已经就绪，现在可以进入 M2 密码库生命周期。

## What Changes

- 新增 `.vault` 二进制容器：Magic、容器版本、Header、加密 payload，支持版本校验和篡改检测。
- 新增两层密钥体系：主密码经 scrypt 派生 KEK，KEK 包裹随机 DEK，DEK 加密 payload；AAD 绑定 Header 关键参数。
- 新增原子保存：同目录临时文件 → fsync → rename；失败不破坏原文件；保存前检测外部修改。
- 新增会话生命周期：创建、打开、解锁、手动锁定、自动锁定、关闭；DEK/KEK 仅存在于主进程，锁定后清零。
- 新增最小 IPC：`vault:create`、`vault:open`、`vault:unlock`、`vault:save`、`vault:lock`、`vault:get-session`、`session:touch` 及锁定/保存失败事件。
- 新增最小界面：欢迎页、创建密码库、打开/解锁密码库、锁定页、空工作台，并接入真实会话状态。
- 新增单元与集成测试：字节级容器往返、错误密码、任意字节篡改、原子保存、外部修改检测、自动锁定与完整生命周期。

不包含：凭据 CRUD、图片、分类/标签管理、搜索、导入导出、修改主密码、剪贴板清理、设置页完整功能。

## Capabilities

### New Capabilities

- `vault-file`: `.vault` 容器格式、密钥层级、加解密认证、原子持久化、备份与损坏处理。
- `vault-session`: 创建、打开、解锁、手动/自动锁定、关闭会话的状态与 IPC 行为。

### Modified Capabilities

无。当前项目还没有既有 specs。

## Impact

- 代码：`src/main/services/`（crypto、vault-file、session、paths、logger）、`src/main/ipc/`、`src/shared/`（容器类型、schema、错误码使用）、`src/preload/`、`src/renderer/`（欢迎、创建、打开、锁定、首页状态）。
- IPC：新增 7 个 invoke 通道与 2 个事件通道，沿用现有 `Result<T>` 契约。
- 依赖：仅使用 Node 官方 `crypto` 与 `fs`，不新增运行时依赖。
- 数据：新增 `.vault` 文件（schemaVersion 2）；不引入数据库或任何网络行为。
