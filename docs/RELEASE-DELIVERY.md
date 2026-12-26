# 钥匣 KeyNest 1.0.0 发行交付报告

- 版本：1.0.0
- 日期：2026-12-26
- 变更：项目重置为单一初始版本；保留 Windows 手动分发链路与既有交付能力
- 分发渠道：GitHub Releases（<https://github.com/Lovcy/keynest/releases>）

## 1. 范围

1.0.0 是仓库历史重置后的唯一初始发行版本，交付 Windows 手动分发链路：

- GitHub Releases 版本分发（每个版本一个 Release）。
- 发布物料：版本说明、隐私政策、安全说明、第三方依赖许可证清单。
- 真实 NSIS 安装包的**安装 → 覆盖升级 → 卸载**验收链路（见 §3.1）。
- 手动更新说明、SHA-256 核对步骤与 SmartScreen 引导。
- 明确移出范围：代码签名、自动更新。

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
| `npm run verify` | 通过：typecheck、ESLint、Prettier、120 个测试文件 / 1040 个测试、OpenSpec 30/30 |
| `npm run dist` | 由 GitHub Actions `Release` 工作流在推送 `v1.0.0` 标签时执行：NSIS 安装包 + Portable 免安装包，未签名 |
| `npm run report:hashes` | 由 `Release` 工作流执行：生成 `docs/artifact-hashes.json` 与 `dist/SHA256SUMS.txt`（2 条），并回写默认分支 |
| `npm run report:licenses` | 由 `Release` 工作流执行：生成 `docs/THIRD_PARTY_LICENSES.md` |
| `npm run release:notes` | 由 `Release` 工作流执行：从 `CHANGELOG.md` 提取 `1.0.0` 段落 |
| GitHub Actions `Release` 工作流 | 推送 `v1.0.0` 标签触发：Verify → 构建 → 发布 |

### 3.1 真实安装 / 升级 / 卸载验收

真实 NSIS 安装包的安装 → 覆盖升级 → 卸载三态验收由 `npm run smoke:install` 执行。1.0.0 重新打包后尚未在本地重新执行该脚本，发布后应以 CI 产物补跑并记录结果；此前 0.2.0 产物上同一链路（静默安装、隔离数据目录创建密码库、覆盖升级后解锁、清理 Native Messaging 注册表、静默卸载后用户数据保留）已验收通过。

## 4. 产物与校验和

| 产物 | 大小 | SHA-256 |
| --- | --- | --- |
| `dist/KeyNest-Setup-1.0.0.exe` | 见 `docs/artifact-hashes.json` | 见 `docs/artifact-hashes.json` |
| `dist/KeyNest-Portable-1.0.0.exe` | 见 `docs/artifact-hashes.json` | 见 `docs/artifact-hashes.json` |

产物哈希由 CI 构建生成并写入 `docs/artifact-hashes.json`，本地构建无法复现，因此以 `Release` 工作流回写的清单为准；人工核对清单见 Release 资产中的 `dist/SHA256SUMS.txt`。

核对方法：

```powershell
Get-FileHash -Algorithm SHA256 .\KeyNest-Setup-1.0.0.exe
```

## 5. 未验证项

| 项 | 说明 |
| --- | --- |
| 代码签名 | 未签名（个人开发者无企业主体），首次运行有 SmartScreen 提示 |
| 自动更新 | 未实现，更新由用户手动下载安装包 |
| macOS / Linux | 未构建、未验证 |
| 1.0.0 安装 / 升级 / 卸载实机验收 | 尚未在 1.0.0 产物上重新执行 `npm run smoke:install` |
| 旧版本跨二进制回归 | 未保留真实旧版本安装包二进制，仅用夹具验证容器兼容 |

## 6. 回滚方式

- **发布流程回滚**：回退 `.github/workflows/release.yml` 即可；已发布的 Release 不受影响。
- **版本回滚**：用户从 Releases 下载上一版本安装包覆盖安装，密码库、设置与备份不受影响。
- **卸载**：系统卸载程序只清理程序文件与 Native Messaging 注册表项，不删除用户数据。
