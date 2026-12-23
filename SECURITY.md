# 安全策略

## 支持版本

| 版本 | 支持 |
| --- | --- |
| 0.2.x | ✅ |
| < 0.2 | ❌ |

## 安全模型

KeyNest 是纯本地桌面应用，不包含服务端、数据库、账号体系与云同步。

- **无网络请求**：应用不加载远程资源，CSP 为 `connect-src 'none'`，代码中不引入网络请求库。
- **仅用官方密码学**：加解密只使用 Node.js 内置 `crypto`，不引入第三方密码学实现。
- **密钥不出主进程**：主密码派生密钥与数据密钥只存在于主进程内存，不通过 IPC 传给渲染进程。
- **明文不落盘**：密码、PIN、卡号、持卡人、备注只存在于加密容器与当前会话内存中。
- **日志脱敏**：只记录结构化白名单字段，键名匹配 `/password|secret|token|credential|master/i` 的字段一律丢弃。
- **安全基线**：`contextIsolation`、`sandbox`、`nodeIntegration: false`、`webSecurity` 保持开启，并拦截导航、新窗口、webview 与权限请求。

详细实现见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) 与 [README.md](README.md#安全模型)。

## 报告漏洞

**请勿在公开 issue 中报告安全漏洞。**

请通过 GitHub 私有安全公告提交：

<https://github.com/Lovcy/keynest/security/advisories/new>

请尽量包含：

- 漏洞类型与影响范围
- 复现步骤（含最小输入）
- 受影响的版本与文件
- 建议的修复方向（可选）

维护者会尽快确认并回复处理计划。

## 不在范围内

以下情况不属于本项目的安全缺陷：

- 未签名安装包触发的 Windows SmartScreen 提示
- 操作系统层面的恶意软件、键盘记录器或内存抓取
- 主密码强度不足导致的离线爆破
- 用户主动分享或丢失的 `.vault` 文件
- 用户自行修改客户端后引入的问题