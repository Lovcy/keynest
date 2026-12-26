# 钥匣 · KeyNest

> 个人凭据工作台：本地加密、离线可用、无需部署的桌面应用。

KeyNest 把全部凭据保存在你自己选择的 `.vault` 文件中，用主密码派生密钥加密。没有服务器、没有账号体系、没有云端同步，应用不会发起任何网络请求。

## 特性

- **本地密码库**：创建、打开并加密保存单个 `.vault` 文件，路径由系统对话框选择。
- **凭据管理**：网站、邮箱、游戏、软件、银行卡、其他六类凭据，每条支持多个账号项。
- **组织方式**：内置分类、自定义标签、收藏与置顶，支持按非秘密字段搜索。
- **图片附件**：为凭据附加 PNG / JPEG / WebP / SVG 图片。
- **会话安全**：自动锁定（5 / 15 / 30 分钟或关闭）、剪贴板定时清除、锁定即丢弃明文。
- **加密转移**：加密导出与导入，支持备份提醒。
- **浏览器扩展**：随安装包分发，在 Chrome / Edge 登录页手动填充凭据；不自动填充、不提交表单、不保存数据。
- **界面**：中文界面，浅色 / 跟随系统主题。

## 安全模型

| 项目 | 实现 |
| --- | --- |
| 口令派生 | scrypt（N=65536，r=8，p=1），32 字节 KEK |
| 数据密钥 | 随机 32 字节 DEK，由 KEK 经 AES-256-GCM 包装 |
| 负载加密 | AES-256-GCM，12 字节 nonce，16 字节 tag，header 作为 AAD |
| 容器格式 | `PWVB` 魔数 + 版本号 + JSON header + gzip 压缩密文 |
| 写入方式 | 临时文件 + 原子重命名 |
| 密钥位置 | 仅主进程内存；渲染进程只持有当前会话的明文数据 |

密码、PIN、卡号等字段按原始字符串处理：不 trim、不转数字、不改大小写、不丢前导零。

应用不加载远程资源：无 CDN、无远程字体、无在线图标，CSP 为 `connect-src 'none'`。

## 下载与安装

所有版本发布在 GitHub Releases，历史版本长期保留、可随时下载：

<https://github.com/Lovcy/keynest/releases>

每个 Release 包含：

| 文件 | 说明 |
| --- | --- |
| `KeyNest-Setup-<version>.exe` | NSIS 安装包（per-user，可选安装目录） |
| `KeyNest-Portable-<version>.exe` | 免安装单文件，数据写在可执行文件旁的 `data/` |
| `SHA256SUMS.txt` | 校验和清单 |
| 版本说明 | Release 正文，取自 `CHANGELOG.md` |

### 首次运行的 SmartScreen 提示

产物**未做代码签名**。首次运行时 Windows SmartScreen 会提示「未知发布者」，点「更多信息」→「仍要运行」即可。这是预期行为，不是中毒。

### 校验下载文件

下载后核对 SHA-256，确认文件未被篡改：

```powershell
Get-FileHash -Algorithm SHA256 .\KeyNest-Setup-<version>.exe
```

结果应与 `SHA256SUMS.txt` 中对应行一致（不区分大小写）。不一致请重新下载，不要安装。

### 手动更新与回滚

应用**不会**在后台检查或下载更新。有新版本时：

1. 打开 Releases 页面，下载新版 `KeyNest-Setup-<version>.exe`；
2. 双击运行，覆盖安装到原目录；
3. 启动应用，用主密码解锁原有密码库。

安装与升级只覆盖程序文件，**不会**修改或删除 `.vault`、设置与备份。回滚同理：从 Releases 下载旧版本安装包覆盖安装即可。

卸载时只清理 Native Messaging 注册表项，密码库、设置与备份保留在原位置。

## 快速开始

环境要求：Node.js >= 22、npm。

```bash
npm install
npm run dev
```

打包 Windows x64 安装包与便携版：

```bash
npm run dist
npm run dist:portable
```

产物输出到 `dist/`：

- `KeyNest-Setup-<version>.exe`（NSIS 安装包）
- `KeyNest-Portable-<version>.exe`（免安装单文件）

产物未做代码签名，首次运行 Windows SmartScreen 可能提示“未知发布者”，属预期行为。

## 使用流程

1. 首次启动选择“创建密码库”，设置主密码。
2. 解锁后添加凭据，按分类与标签组织。
3. 通过“转移”导入 / 导出加密备份。
4. 离开时手动锁定，或等待自动锁定。

**请妥善保管主密码与 `.vault` 文件。主密码无法找回，丢失后无法解密数据。**

## 项目结构

```
src/
  main/       主进程：加密、文件、剪贴板、会话、日志
  preload/    contextBridge 暴露的窄接口
  renderer/   React 18 + Ant Design 5 界面
  shared/     纯类型、常量、zod schema、迁移函数
  test/       单元、集成、组件与 E2E 测试
docs/         架构、性能、UI 评审与交付文档
openspec/     OpenSpec 规格与变更记录
resources/    构建资源与图标
```

## 开发与验证

```bash
npm run typecheck      # TypeScript
npm run lint           # ESLint
npm run format:check   # Prettier
npm run test           # Vitest
npm run openspec:validate
npm run verify         # 以上全部
npm run test:e2e       # Playwright + Electron
npm run benchmark      # 500 条凭据性能基准
```

## 文档

- [docs/BROWSER_EXTENSION.md](docs/BROWSER_EXTENSION.md)：浏览器扩展实现、安装与权限
- [docs/USER_MANUAL.md](docs/USER_MANUAL.md)：面向使用者的完整手册
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)：分层、目录与工程约束
- [REQUIREMENTS.md](REQUIREMENTS.md)：产品需求与验收标准
- [TECHNICAL_DESIGN.md](TECHNICAL_DESIGN.md)：技术设计
- [docs/PERFORMANCE.md](docs/PERFORMANCE.md)：性能基准与测量方法
- [docs/E2E.md](docs/E2E.md)：端到端测试说明
- [SECURITY.md](SECURITY.md)：安全模型与漏洞报告
- [docs/PRIVACY.md](docs/PRIVACY.md)：隐私政策
- [docs/THIRD_PARTY_LICENSES.md](docs/THIRD_PARTY_LICENSES.md)：第三方依赖许可证清单
- [CHANGELOG.md](CHANGELOG.md)：版本变更

## 已知限制

- 仅验证 Windows x64；未在 macOS / Linux 构建。
- 产物未签名，首次运行有 SmartScreen 提示。
- 不含自动更新，需从 Releases 手动下载安装包。
- 不提供云同步与多人协作；浏览器扩展只做手动填充，不自动填充、不提交表单。

## 许可证

[MIT](LICENSE) © 2026 Lovcy