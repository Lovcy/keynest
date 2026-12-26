# 浏览器扩展（Chrome / Edge）

钥匣的浏览器扩展让用户在登录页**手动**把凭据填充到当前页面。扩展不自动填充、不保存任何数据、不发起除 Native Messaging 之外的请求。

## 1. 安装

扩展随安装包与便携版分发，位于 `<安装目录>/resources/extension`，以「已解压的扩展程序」方式加载，不发布商店。

1. 安装钥匣并启动，解锁密码库。应用启动时会自动注册 Native Messaging host（写入 `HKCU` 下 Chrome 与 Edge 的 `NativeMessagingHosts\com.keynest.app.bridge`）。
2. 在「设置 → 浏览器扩展」卡片查看扩展目录与可用状态，点击「打开扩展目录」可直接在资源管理器中定位。
3. Chrome 打开 `chrome://extensions`（Edge 打开 `edge://extensions`），开启「开发者模式」，点击「加载已解压的扩展程序」，选择 `<安装目录>/resources/extension` 目录。
4. 扩展 ID 固定为 `mielldfebdgoddhhejpplibmmkooaink`，由 `extension/public/manifest.json` 的 `key` 字段推导。ID 必须与 `src/shared/constants.ts` 的 `BRIDGE_EXTENSION_ID` 一致，否则 host 会拒绝连接。host 的 `allowed_origins` 写作 `chrome-extension://<扩展 ID>/*`：Chrome 把该字段当 match pattern 解析，必须带路径段。

源码开发时，`npm run build:extension` 会把扩展构建到仓库根 `dist-extension/`；`npm run dist` 与 `npm run dist:portable` 会先构建扩展再打包，安装包因此始终携带最新扩展。

## 2. 权限

`extension/public/manifest.json`：

```json
{
  "permissions": ["nativeMessaging", "scripting"],
  "host_permissions": ["http://*/*", "https://*/*"]
}
```

| 权限 | 用途 |
| --- | --- |
| `nativeMessaging` | 通过 `chrome.runtime.connectNative('com.keynest.app.bridge')` 调用桌面应用的只读桥接协议 |
| `scripting` | 用户点击「填充」后，把 `content.js` 注入当前标签页 |
| `host_permissions: http/https` | 读取当前标签页的 origin，并向该标签页注入 content script |

**为什么是全站点主机权限**：Playwright 无法模拟点击浏览器工具栏图标，没有主机权限就拿不到 `chrome.scripting.executeScript` 的授权，自动 E2E 只能覆盖查询链路，填充环节只能人工验收。因此选择用主机权限换取完整链路可自动化。

即使有主机权限，扩展**也不声明静态 `content_scripts`**：页面在用户点击扩展之前不运行任何扩展脚本。

**已确认的边界例外（2026-12-25）**：扩展会在用户点击后读取当前页面**登录表单**的用户名与密码字段，用于「保存到钥匣」表单的预填。该读取：

- 只在用户点击扩展图标后发生，页面加载时不读取；
- 只读取登录表单字段（与填充复用同一套字段定位规则），不读取页面其他输入框或文本；
- 不修改页面、不提交表单、不派发事件；
- 捕获结果只存在于 popup 内存，popup 关闭即清除。

不声明 `activeTab`、`tabs`、`<all_urls>`，也不声明 `externally_connectable`。

## 3. 使用步骤

### 填充

1. 在 http 或 https 登录页点击工具栏的钥匣图标。
2. popup 显示当前站点匹配的凭据列表：凭据名称、类型、用户名、账号项数量。列表不含密码、PIN、卡号或备注。
3. 点击一条凭据，进入确认区（只显示凭据名称与用户名，**不含密码**）。
4. 点击「填充」。扩展此时才向 host 请求 `GET_FILL_DATA`，把用户名与密码写入页面，并派发 `input` / `change` 事件让页面框架感知。
5. 点击「取消」或关闭 popup，页面保持不变。

扩展**不会**提交表单，也不会触发登录请求。

### 保存到钥匣

1. 在 http 或 https 页面点击扩展图标，点击「保存到钥匣」（匹配列表与空状态都提供该入口）。
2. 扩展读取当前页面登录表单的用户名与密码预填到表单，并请求 `GET_TAGS` 列出既有标签供选择。
3. 填写名称、类型、用户名、密码、网站链接与标签。网站链接默认是当前页面 origin，密码框默认遮挡。
4. 点击「保存到钥匣」。扩展先按与主进程一致的规则校验表单；不合法时不发送 `SAVE_CREDENTIAL`，并在对应字段下显示固定提示，保留已输入内容：
   - 名称：去除首尾空白后必填，最多 100 个字符（「请填写名称」「名称不能超过 100 个字符」）；
   - 用户名：必填，最多 256 个字符（「请填写用户名」「用户名不能超过 256 个字符」）；
   - 密码：可为空，最多 1024 个字符（「密码不能超过 1024 个字符」）；
   - 网站链接：可为空，非空时必须是合法的 http/https 网址且不超过 2048 个字符（「网站链接不能超过 2048 个字符」「网站链接格式不正确，请输入 http:// 或 https:// 开头的有效网址」）；
   - 标签：最多 20 个，单个标签最多 32 个字符（「标签最多填写 20 个」「单个标签不能超过 32 个字符」）。
   校验通过后扩展发送 `SAVE_CREDENTIAL`，由桌面端界面按「站点 + 用户名」合并进当前密码库并落盘。
5. 保存成功显示「已保存到钥匣」或「已合并到既有凭据」；同名冲突显示「该站点下已存在相同用户名的账号」。

桌面端未运行或已锁定时保存会失败并显示固定提示，扩展不会缓存待保存的内容。

## 4. 最低浏览器版本

`minimum_chrome_version: 114`（`chrome.scripting` 与 MV3 的最低要求）。Edge 对应版本同样适用。

## 5. 已知限制

- **跨域 iframe 内的登录表单不支持填充**。content script 只在顶层文档注入，popup 会显示固定提示。
- 扩展图标使用项目 logo，`extension/public/icons/` 提供 16 / 32 / 48 / 128 四种尺寸；`manifest.json` 的 `icons` 与 `action.default_icon` 指向这些文件。
- **不发布 Chrome Web Store / Edge Add-ons**，只随安装包提供 unpacked 目录；Chrome 可能提示「请停用以开发者模式运行的扩展程序」。
- **保存依赖桌面端运行**：扩展不缓存待保存内容，桌面端未运行或已锁定时保存直接失败。
- 每次打开 popup 都会重新连接 host 并重新查询，不复用上一次结果。

## 6. 开发与构建

```powershell
npm run build:extension          # 构建扩展到 dist-extension/
npm run dist                     # 先构建扩展，再打包安装包与便携版
npm run typecheck                # 含 tsconfig.extension.json
node scripts/extension-id.mjs    # 从 manifest 的 key 推导扩展 ID
```

构建分两步，因为 content script 必须打成单个 IIFE（classic script），而 popup 是 ES 模块：

- `vite.extension.config.ts` —— popup（HTML 入口）
- `vite.extension-content.config.ts` —— content（IIFE，输出 `content.js`）

**版本来源**：`extension/public/manifest.json` 里**不写 `version`**，由 `vite.extension.config.ts` 在构建时从 `package.json` 注入到 `dist-extension/manifest.json`。这样扩展版本与应用版本永远一致，不会出现「应用升级了、扩展还是旧版」的情况。设置页「关于」卡片会显示两者并标出是否一致。

源码结构：

```text
extension/
  public/manifest.json      扩展清单（含固定 key，不含 version）
  public/icons/             扩展图标（16 / 32 / 48 / 128）
  popup.html                popup 页面
  popup.ts                  popup 入口：解析标签页、连接 host、注入并填充
  content.ts                content script 入口
  style.css                 popup 样式
  lib/
    bridge-client.ts        Native Messaging 客户端（可注入端口）
    content-script.ts       填充消息处理（可注入作用域）
    fill-fields.ts          字段定位与填充（纯 DOM）
    popup-controller.ts     popup 控制器：查询 → 确认 → 填充
    popup-view.ts           popup 视图
    save-validation.ts      保存表单提交前校验（固定中文提示）
    tab-target.ts           目标标签页解析
```

## 7. 自动化 E2E

```powershell
npm run test:e2e:extension
```

该脚本依次执行 `npm run build`、`npm run build:extension`、`npx electron-builder --win --dir`、`playwright test --config playwright.extension.config.ts`。

E2E 会：

1. 用临时 `--user-data-dir` 启动打包后的 `dist/win-unpacked/keynest.exe`，应用自动注册 host manifest。
2. 通过 UI 自动化创建密码库并添加一条凭据。
3. 启动本地 HTTP 登录页。
4. 用 Playwright 的 Chromium 以 `--load-extension=dist-extension` 加载扩展。
5. 打开登录页与 `popup.html`，断言查询、确认、填充全链路。
6. 收尾关闭浏览器与应用、删除两个 Native Messaging 注册表项、删除临时目录。

E2E 只使用 `example.test` 与 `127.0.0.1` 假数据。

## 8. 安全边界

- 扩展不持久化任何明文：不写 `chrome.storage`、`localStorage`、`indexedDB`。popup 关闭即释放连接与内存中的凭据。
- 扩展不发起除 Native Messaging 之外的远程请求，不注入第三方脚本，不加载远程代码。
- 扩展不写日志；`console` 输出中不出现用户名、密码或凭据 id。
- 错误只显示 `src/shared/error-codes.ts` 中的固定文案，不显示原始错误对象或消息内容；保存表单校验提示同样是固定文案，不回显用户输入。
- 秘密只在用户点击「填充」后短暂存在于 popup 内存，确认区不显示密码。