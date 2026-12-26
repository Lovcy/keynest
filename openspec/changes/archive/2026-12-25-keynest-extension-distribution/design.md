# Design

## Context

当前扩展只通过 `npm run build:extension` 产出到仓库根目录 `dist-extension/`，`electron-builder.yml` 的 `files` 只包含 `out/**`、`resources/**` 与 `package.json`，因此安装包与便携版都不含扩展。桌面应用已经在启动时注册 Native Messaging host（`src/main/services/native-manifest.ts`），但没有任何界面告诉用户扩展在哪里、怎么装。

现有可复用的约束：

- IPC 统一走 `handle()`，返回 `Result<T>`；新增通道需同步通道常量、IPC 类型、preload、主进程 handler、契约测试五处。
- 主进程服务通过依赖注入便于单测（如 `native-manifest.ts` 的 `NativeManifestDeps`）。
- 设置页由多个 `Card` 组成，渲染进程不直接访问 Node 或文件系统。
- 扩展 manifest 含固定 `key`，ID 必须与 `BRIDGE_ALLOWED_ORIGINS` 一致。

## Goals / Non-Goals

**Goals:**

- 安装包与便携版携带可直接加载的扩展目录。
- 提供只读的扩展信息与「打开扩展目录」能力。
- 在设置页给出可执行的 Chrome/Edge 安装引导与桥接注册状态。
- 为路径解析、信息组装与通道契约补测试。

**Non-Goals:**

- 不实现浏览器扩展的静默安装或自动加载：Chrome 不允许普通应用未经企业策略直接安装 unpacked 扩展。
- 不发布 Chrome Web Store / Edge Add-ons，不做扩展自动更新。
- 不改变扩展权限、固定 ID、桥接协议或填充行为。
- 不在 Release 中额外附扩展 zip；扩展随安装包分发即可。

## Decisions

### 1. 用 `extraResources` 而不是 `files`

`extraResources` 把 `dist-extension/` 复制到 `<安装目录>/resources/extension`，位于 asar 之外，Chrome 可以直接把它当作已解压扩展加载。若放进 `files`，内容会被打进 `app.asar`，Chrome 无法加载。

```yaml
extraResources:
  - from: dist-extension
    to: extension
```

### 2. 路径解析：打包看 `process.resourcesPath`，开发看仓库根

- 打包：`join(process.resourcesPath, 'extension')`
- 开发：`join(app.getAppPath(), 'dist-extension')`

不复制到 `userData`：复制会产生第二份副本，升级后容易停留在旧版本，且需要额外的清理逻辑。路径解析做成纯函数 `resolveExtensionDir({ isPackaged, resourcesPath, appPath })`，便于单测。

### 3. host 注册状态用 `reg query` 读取

`native-manifest.ts` 目前只负责写入。新增 `readNativeManifestRegistration()`，对 Chrome 与 Edge 两个注册表项分别执行 `reg query <key> /ve`，成功即视为已注册。非 Windows 平台返回两者均未注册。查询失败按未注册处理，不抛异常。

不通过「文件是否存在」判断：manifest 文件可能写了但注册表项没写成功，或安装位置变化后注册表仍指向旧路径。

### 4. 两个 IPC 通道都不接收路径参数

- `extension:get-info`：无入参，返回 `{ extensionDir, available, extensionId, hostRegistered: { chrome, edge } }`。
- `extension:reveal`：无入参，主进程自行解析目录后调用 `shell.showItemInFolder(join(dir, 'manifest.json'))`。

`reveal` 不接受渲染进程传入的路径，符合 `AGENTS.md` 中「不得接受渲染进程任意构造的写入路径」的约束。目录不可用时抛 `E_INVALID_INPUT`，由统一 IPC 层转成固定文案。

### 5. 复制路径复用 Ant Design 的 `copyable`

扩展目录不是秘密，不需要走带自动清除的剪贴板 IPC。设置卡片用 `Typography.Text copyable={{ text: extensionDir }}` 即可，避免为一条路径新增通道或语义错误的 `CopyKind`。

### 6. 构建顺序放在 `dist` 脚本，而不是 `build`

`build` 被 `dev`、E2E 与 benchmark 复用，把扩展构建塞进去会拖慢这些路径。改为：

```json
"dist": "npm run build && npm run build:extension && electron-builder --win",
"dist:portable": "npm run build && npm run build:extension && electron-builder --win portable"
```

`test:e2e:extension` 已经单独构建扩展，不受影响。

### 7. 测试落点

- `resolveExtensionDir` 与 `buildExtensionInfo` 的纯逻辑单测。
- `readNativeManifestRegistration` 用注入的 `run` 模拟成功/失败/非 Windows。
- 契约测试补充两个新通道名。
- `smoke:install` 增加「安装目录下存在 `resources/extension/manifest.json`」断言。

## Risks / Trade-offs

- **安装目录可能被安全软件拦截读取** → 卡片同时提供复制路径与打开目录；用户可把扩展目录复制到任意位置再加载。
- **Chrome 可能提示「请停用以开发者模式运行的扩展程序」** → 这是 unpacked 扩展的固有限制，文档如实说明，不承诺商店级体验。
- **`reg query` 在无 Chrome/Edge 的机器上返回错误** → 统一按未注册处理，界面显示固定文案，不暴露原始错误。
- **扩展目录随安装包增大体积** → 扩展产物很小（当前约 10 KB 级），可忽略。
- **`dist-extension/` 缺失时打包可能产出空目录** → 构建顺序保证先构建；若仍缺失，设置页显示「扩展目录不可用」，核心功能不受影响。

## Migration Plan

无数据格式变更，无需迁移。回滚只需还原 `electron-builder.yml`、`package.json` 脚本与新增的 IPC/UI；已安装用户的 `.vault`、设置与备份不受影响。

## Open Questions

无。