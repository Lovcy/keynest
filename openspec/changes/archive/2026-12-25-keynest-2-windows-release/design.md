# Design

## Context

现状（源码确认）：

- `electron-builder.yml` 已配置 Windows x64 NSIS（`oneClick: false`、`perMachine: false`、可选安装目录）与 Portable 双产物；`resources/nsis/installer.nsh` 的 `customUnInit` 只删除 Native Messaging 注册表项，不删用户数据。
- `scripts/report-hashes.mjs` 扫描 `dist/*.exe`，输出 `docs/artifact-hashes.json`。
- `scripts/smoke-packaged.mjs` 与 `scripts/smoke-upgrade.mjs` 启动的是 `dist/win-unpacked/keynest.exe`（解包产物），不是真实安装包。
- CI 只在 `push(main)` / PR 上跑 `npm run verify` + `npm run build`，不构建安装包、不发布。
- 产物未签名；仓库无 `electron-updater`、无 `publish` 配置、主进程零网络代码。

约束：不引入新运行时依赖；不改变加密、vault 格式、IPC 契约与安全基线；AGENTS.md §1 的「禁止自动更新」保持不变。

## Goals / Non-Goals

**Goals:**

- 让「发布一个版本」变成可重复、可核对的流程：打 tag → 构建 → 生成校验和 → 创建 Release。
- 用真实 NSIS 安装包验证安装、覆盖升级、卸载三态，而不是解包产物。
- 发布物料（版本说明、隐私政策、安全说明、第三方依赖许可证）随 Release 一起可获取。
- 用户能按文档手动更新并核对 SHA-256。

**Non-Goals:**

- 代码签名与自动更新（已决定移出 2.0 范围）。
- 修改安装目录策略、卸载行为或 vault 存储位置。
- 引入更新服务器、发布后端或任何应用内网络请求。
- macOS 发行（阶段 8）。

## Decisions

### D1：分发渠道用 GitHub Releases，发布走 tag 触发的 Actions 工作流

**选择**：新增 `.github/workflows/release.yml`，在推送 `v*` tag 时于 `windows-latest` 执行 `npm ci` → `npm run verify` → `npm run dist` → `npm run report:hashes` → 用 `softprops/action-gh-release` 创建 Release 并上传资产。

**理由**：Release 资产与 tag 指向的 commit 绑定，校验和由 CI 生成，避免「本地构建的版本和仓库不一致」。历史 Release 由 GitHub 默认长期保留。

**备选**：本地 `npm run dist` 后手动 `gh release create`。更简单，但产物与 commit 的对应关系靠人工保证，且校验和可能来自不同构建。

**影响**：工作流需要 `contents: write` 权限；仅在 tag 推送时触发，不影响现有 CI。

### D2：校验和同时产出机器可读与人工可读两种格式

**选择**：扩展 `scripts/report-hashes.mjs`，在保留 `docs/artifact-hashes.json` 的同时，生成 `dist/SHA256SUMS.txt`（`<sha256>  <filename>` 每行一条）。

**理由**：Windows 用户用 `certutil -hashfile` 或 `Get-FileHash` 核对，纯文本比 JSON 更容易抄写和比对；JSON 继续供脚本与 CI 消费。

**备选**：只保留 JSON。用户核对门槛高，容易出错。

### D3：真实安装验收用独立脚本，不复用现有 smoke 脚本

**选择**：新增 `scripts/smoke-install.mjs`，流程为：

1. 以 `/S /D=<临时目录>` 静默运行 NSIS 安装包；
2. 用隔离的 `--user-data-dir` 启动已安装程序，创建密码库与一条凭据；
3. 再次运行安装包覆盖升级，确认密码库仍可解锁；
4. 从卸载注册表项读取 `UninstallString`，以 `/S` 静默卸载；
5. 断言密码库文件、设置与备份仍在原位置，Native Messaging 注册表项已删除。

现有 `smoke-packaged.mjs` / `smoke-upgrade.mjs` 保留，继续覆盖解包产物的快速路径。

**理由**：解包产物不经过 NSIS 的安装/卸载逻辑，无法证明「升级不删 vault」「卸载不删 vault」。两者覆盖不同风险，不能互相替代。

**备选**：把安装验收塞进 Playwright E2E。E2E 的隔离模型（临时 userData、非打包构建）与真实安装冲突，且安装/卸载是进程外操作，Playwright 并不擅长。

### D4：发布物料复用现有文档，只补缺口

**选择**：

- 版本说明：复用 `CHANGELOG.md` 对应版本段落，作为 Release 正文。
- 隐私政策：新增 `docs/PRIVACY.md`。
- 安全说明：复用根目录 `SECURITY.md`，不新建。
- 第三方依赖许可证：新增 `scripts/report-licenses.mjs`，用 `npm ls --all --json` 递归解析依赖树，读取各包 `package.json` 的 `license` 字段，输出 `docs/THIRD_PARTY_LICENSES.md`。

**理由**：避免同一份安全说明出现两个版本；许可证清单必须可重复生成，手写会随依赖更新而失真。

**备选**：引入 `license-checker` 等第三方工具。违反「不引入新依赖」约束，且增加供应链面。

### D5：回滚 = 用户手动安装旧版本

**选择**：文档说明「回滚」为从 Releases 下载旧版本安装包覆盖安装；vault、设置与备份不受影响。

**理由**：没有自动更新，就没有「更新失败回滚」的运行时概念。NSIS 安装是文件覆盖，降级安装不涉及数据迁移。

**备选**：保留上一版安装包在本地。用户本来就持有旧 Release 链接，无需额外机制。

## Risks / Trade-offs

- **NSIS 静默安装/卸载在不同 Windows 版本上行为不一致** → 验收脚本失败时输出安装日志路径与退出码；先在当前 Windows 11 环境实测通过，再纳入发布流程。
- **静默安装目录与用户实际安装目录不同** → 脚本用 `/D=` 指定临时目录，并用隔离的 `--user-data-dir`，不触碰真实 `%APPDATA%`。
- **卸载注册表项路径随安装范围变化**（per-user vs per-machine）→ 脚本同时查询 `HKCU` 与 `HKLM` 的 Uninstall 键，取匹配 `DisplayName` 的项。
- **许可证脚本遗漏传递依赖** → 用 `npm ls --all --json` 递归，并在产物中记录依赖总数，便于人工抽查。
- **Release 资产体积** → 安装包约百 MB 量级，远低于 GitHub 单文件 2 GB 限制。
- **CI 发布失败导致 tag 已推但 Release 未建** → 工作流失败时保留 tag，修复后可重跑；不影响已发布版本。

## Migration Plan

无数据迁移。发布流程变更不影响现有用户：

1. 合并本变更后，现有 `npm run dist` 仍可本地出包。
2. 首次发布时打 `v<version>` tag，由工作流构建并创建 Release。
3. 回滚发布流程：回退工作流文件即可，已发布的 Release 不受影响。

## Open Questions

- 本次发布的版本号是 `2.0.0` 还是延续 `0.3.0`？影响 tag 名与 Release 标题，不影响规格与任务拆分，可在发布前确定。
- 是否所有历史版本都长期保留在 Releases 页面，还是只保留最近 N 个？当前按「全部保留」设计，如需清理需另行确认。