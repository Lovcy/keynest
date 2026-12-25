# Tasks

## 1. 打包与构建顺序

- [x] 1.1 在 `electron-builder.yml` 增加 `extraResources`，把 `dist-extension/` 复制为 `extension`，并运行 `npx electron-builder --win --dir` 确认 `dist/win-unpacked/resources/extension/manifest.json` 存在
- [x] 1.2 修改 `package.json` 的 `dist` 与 `dist:portable`，在 `electron-builder` 前执行 `npm run build:extension`，并检查脚本字符串与 `npm run` 解析结果
- [x] 1.3 在 `scripts/smoke-install.mjs` 增加安装目录扩展断言，运行 `npm run smoke:install` 确认断言通过

## 2. 主进程扩展信息服务

- [x] 2.1 新增 `src/main/services/extension-distribution.ts` 的 `resolveExtensionDir` 纯函数（打包取 `resourcesPath/extension`，开发取 `appPath/dist-extension`），补单测覆盖两条分支与路径拼接
- [x] 2.2 新增 `buildExtensionInfo` 纯函数，组装目录、可用性、固定扩展 ID 与 Chrome/Edge 注册状态，补单测覆盖可用与不可用两种输入
- [x] 2.3 在 `native-manifest.ts` 新增 `readNativeManifestRegistration`，用注入的 `run` 读取两个注册表项，补单测覆盖成功、失败与非 Windows

## 3. IPC 契约

- [x] 3.1 在 `ipc-channels.ts` 增加 `extension:get-info` 与 `extension:reveal`，在 `types/ipc.ts` 增加 `ExtensionInfo` 与 `WorkbenchApi.extension`，运行 `npm run typecheck` 确认类型贯通
- [x] 3.2 在 `preload/index.ts` 暴露 `extension.getInfo` 与 `extension.reveal`，在 `main/ipc/index.ts` 注册两个 handler（`reveal` 不接受路径入参），运行 `npm run typecheck` 确认
- [x] 3.3 在 `src/test/unit/framework/ipc-contract.test.ts` 补充两个通道名断言，运行 `npm run test -- src/test/unit/framework/ipc-contract.test.ts` 确认通过

## 4. 设置页安装引导

- [x] 4.1 新增 `ExtensionGuideCard` 组件：展示可用状态、扩展目录（可复制）、打开目录按钮、Chrome/Edge 安装步骤、桥接注册状态与前置条件提示，补组件测试覆盖可用与不可用状态
- [x] 4.2 把 `ExtensionGuideCard` 接入 `SettingsPage`，补渲染测试确认卡片出现且复制路径使用扩展目录
- [x] 4.3 更新 `docs/BROWSER_EXTENSION.md`、`docs/USER_MANUAL.md`、`README.md` 与 `CHANGELOG.md`，删除「扩展不随安装包发布」的旧说明，改为 `<安装目录>/resources/extension`，并逐条核对文档中的路径与步骤

## 5. 集成验证

- [x] 5.1 运行 `npm run verify`，确认 typecheck、lint、格式、测试与 OpenSpec 校验全部通过
- [x] 5.2 运行 `npm run dist`，确认安装包与便携版均包含 `resources/extension`，并记录产物路径
- [x] 5.3 运行 `npm run test:e2e:extension`，确认扩展全链路在打包产物上仍通过
- [x] 5.4 汇报变更文件、执行命令、真实结果与未验证项

## Workflow follow-up

- 用户确认后使用 `openspec-archive-change` 归档并同步主 specs。