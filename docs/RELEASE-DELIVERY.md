# KeyNest 2.0 发行交付报告

- 版本：0.2.0
- 日期：2026-12-24
- 变更：`openspec/changes/keynest-2-windows-release`
- 分发渠道：GitHub Releases（<https://github.com/Lovcy/keynest/releases>）

## 1. 范围

本次交付完成 Windows 手动分发链路：

- GitHub Releases 历史版本分发（每个版本一个 Release，旧版本长期保留）。
- 发布物料：版本说明、隐私政策、安全说明、第三方依赖许可证清单。
- 真实 NSIS 安装包的**安装 → 覆盖升级 → 卸载**三态验收。
- 手动更新说明、SHA-256 核对步骤与 SmartScreen 引导。
- 明确移出 2.0 范围：代码签名、自动更新。

## 2. 环境

| 项目 | 值 |
| --- | --- |
| 操作系统 | Windows 11 x64（10.0.26200） |
| Node.js | v22.23.2 |
| Electron | 45.8.2 |
| electron-builder | 26.18.0 |

## 3. 验证命令与结果

| 命令 | 结果 |
| --- | --- |
| `npm run verify` | 通过：typecheck、ESLint、Prettier、109 个测试文件 / 893 个测试、OpenSpec 29/29 |
| `npm run dist` | 通过：NSIS 安装包 + Portable 免安装包，未签名 |
| `npm run report:hashes` | 通过：生成 `docs/artifact-hashes.json` 与 `dist/SHA256SUMS.txt`（2 条） |
| `npm run report:licenses` | 通过：生成 `docs/THIRD_PARTY_LICENSES.md`（81 个运行时依赖） |
| `npm run release:notes` | 通过：从 `CHANGELOG.md` 提取 0.2.0 段落 |
| `npm run smoke:install` | 通过：真实安装 → 覆盖升级 → 卸载，全部断言成立 |

### 3.1 真实安装 / 升级 / 卸载验收

`npm run smoke:install` 的实际输出：

```json
{
  "installer": "dist\\KeyNest-Setup-0.2.0.exe",
  "version": "0.2.0",
  "vaultSizeBytes": 985,
  "backupFiles": ["smoke.backup-20261224202743446.vault"],
  "installed": true,
  "upgraded": true,
  "uninstalled": true,
  "vaultPreserved": true,
  "settingsPreserved": true,
  "backupPreserved": true,
  "bridgeRegistryRemoved": true
}
```

验收步骤：

1. 以 `/S /D=<临时目录>` 静默安装 NSIS 安装包；
2. 用隔离的 `--user-data-dir` 启动已安装程序，创建密码库与一条备份；
3. 再次运行同一安装包覆盖升级，确认密码库仍可解锁；
4. 模拟用户启用桥接，写入 Chrome / Edge 的 Native Messaging 注册表项；
5. 从卸载注册表项读取 `UninstallString`，以 `/S` 静默卸载；
6. 断言密码库、设置、备份仍在原位置，Native Messaging 注册表项已删除，程序文件已移除。

> 说明：NSIS 卸载程序会复制自身到临时目录执行，原进程先退出，因此脚本轮询等待真实清理完成。

## 4. 产物与校验和

| 产物 | 大小 | SHA-256 |
| --- | --- | --- |
| `dist/KeyNest-Setup-0.2.0.exe` | 124.8 MB | `f8a48172c562b9e6251c01dacfb204db168eb3c2eba1066dbeff6c21ddcfa3a6` |
| `dist/KeyNest-Portable-0.2.0.exe` | 110.2 MB | `a0708a80717ada315eafb7b1ef738e0bd72c084030eadb2b62dd805ce2ad8f09` |

机器可读清单见 `docs/artifact-hashes.json`，人工核对清单见 `dist/SHA256SUMS.txt`。

核对方法：

```powershell
Get-FileHash -Algorithm SHA256 .\KeyNest-Setup-0.2.0.exe
```

## 5. 未验证项

| 项 | 说明 |
| --- | --- |
| 代码签名 | 未签名（个人开发者无企业主体），首次运行有 SmartScreen 提示 |
| 自动更新 | 未实现（已决定移出 2.0 范围），更新由用户手动下载安装包 |
| GitHub Actions 发布工作流 | 已编写并通过 YAML 解析，未在真实 tag 推送上跑过 |
| macOS / Linux | 未构建、未验证 |
| 旧版本跨二进制回归 | 未保留真实 0.1.0 安装包二进制，仅用夹具验证容器兼容 |

## 6. 回滚方式

- **发布流程回滚**：回退 `.github/workflows/release.yml` 即可；已发布的 Release 不受影响。
- **版本回滚**：用户从 Releases 下载旧版本安装包覆盖安装，密码库、设置与备份不受影响。
- **卸载**：系统卸载程序只清理程序文件与 Native Messaging 注册表项，不删除用户数据。