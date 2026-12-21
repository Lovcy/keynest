# 端到端（E2E）冒烟测试

本文说明 M8 引入的 Playwright + Electron 核心流程冒烟测试。测试运行在真实 Electron 窗口与真实主进程中，不使用浏览器模拟环境。

## 命令

```powershell
npm run test:e2e
```

命令先执行 `npm run build`（typecheck + electron-vite 构建），再运行 `playwright test`。服务端/打包相关测试不在默认 `npm run verify` 中，避免每次小改动都构建应用。

只运行某个用例：

```powershell
npx playwright test src/test/e2e/vault-flow.spec.ts
```

前置条件是 `out/` 已由 `npm run build` 生成。

## 测试环境隔离

- `src/test/e2e/app-fixture.ts` 为每次测试创建独立临时目录，设置 `PW_E2E_USER_DATA_DIR` 后启动应用。
- 主进程只在**非打包构建**且该变量存在时调用 `app.setPath('userData', dir)`，并跳过单实例锁；打包产物忽略该变量。
- 密码库文件保存在同一临时目录的 `vaults/` 下，测试结束关闭应用并删除整个临时目录。
- 所有密码由 `fakePassword()` 随机生成，域名使用 `example.test`，不读取或写入用户真实 `%APPDATA%` 数据。

## 对话框替身

原生文件对话框无法由 Playwright 点击，因此测试在主进程中替换 `dialog.showSaveDialog` / `dialog.showOpenDialog`：

```ts
await stubDialogs(app, {
  save: [exportPath],
  open: [importPath]
})
```

替身按队列依次返回预先分配的临时路径，队列为空时返回 `canceled: true`。生产业务代码不感知测试分支。

## 用例范围

| 文件 | 覆盖 |
| --- | --- |
| `welcome.spec.ts` | 启动、临时 userData、欢迎页 |
| `vault-flow.spec.ts` | 创建、关闭、重开、错误密码、正确解锁 |
| `credentials.spec.ts` | 凭据创建/编辑/收藏/搜索/锁定清理/删除 |
| `transfer.spec.ts` | 加密导出、错误密码导入、正确导入恢复凭据 |

## 已知限制

- 不覆盖真实系统文件对话框、安装包安装过程与 Portable 首次解压；这些通过打包后的手工/启动冒烟与交付报告验证。
- 不覆盖系统剪贴板复制，避免测试污染用户剪贴板；剪贴板行为由单元测试覆盖。
- 当前仅面向 Windows x64；测试要求本机可启动 Electron。
- 测试串行执行（`workers: 1`），避免多个实例共享日志与临时设置目录。
