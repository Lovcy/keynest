# Proposal

## Why

扩展目前只存在于源码构建产物 `dist-extension/`：`electron-builder.yml` 只打包 `out/**`、`resources/**` 与 `package.json`，`release.yml` 也只上传安装包与文档，因此只安装安装包的用户拿不到扩展。应用内也没有任何安装入口，用户只能阅读仓库文档。结果是「在登录页填充凭据」这项能力对大多数用户不可达。

## What Changes

- 安装包与便携版通过 `extraResources` 携带 `dist-extension/`，产物落到 `<安装目录>/resources/extension`；`npm run dist` 与 `npm run dist:portable` 先执行 `npm run build:extension`。
- 新增 IPC `extension:get-info`：返回扩展目录、目录是否可用、固定扩展 ID，以及 Chrome 与 Edge 的 Native Messaging host 注册状态。
- 新增 IPC `extension:reveal`：在资源管理器中定位扩展目录。
- 设置页新增「浏览器扩展」卡片：显示可用状态与目录、复制路径、打开目录、Chrome/Edge 安装步骤、桥接注册状态与前置条件提示。
- 更新 `docs/BROWSER_EXTENSION.md`、`docs/USER_MANUAL.md`、`README.md` 与 `CHANGELOG.md`，移除「扩展不随安装包发布」的旧说明。
- 不改变扩展本身的权限、固定 ID、桥接协议或填充行为。

## Capabilities

### New Capabilities

- `extension-distribution`：定义扩展随安装包与便携版分发的位置、构建顺序，以及应用内安装引导所需的信息接口与界面行为。

### Modified Capabilities

无。扩展本体、桥接协议与桌面密码管理行为均不变。

## Impact

- 打包：`electron-builder.yml` 增加 `extraResources`；`package.json` 的 `dist` / `dist:portable` 增加扩展构建步骤。
- 主进程：新增扩展目录解析与 host 注册状态查询；新增两个 IPC handler。
- preload：暴露 `extension.getInfo` 与 `extension.reveal`。
- 渲染进程：设置页新增「浏览器扩展」卡片。
- IPC 契约：通道常量、类型、preload、主进程 handler、契约测试五处同步。
- 文档与 CHANGELOG 更新。
- 不引入新依赖，不放宽任何安全基线。