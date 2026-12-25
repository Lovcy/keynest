# Tasks

## 1. 校验和清单

- [x] 1.1 扩展 `scripts/report-hashes.mjs`，在写出 `docs/artifact-hashes.json` 的同时生成 `dist/SHA256SUMS.txt`（每行 `<sha256>  <filename>`）；验证：`npm run dist && npm run report:hashes` 后文件存在，且用 `Get-FileHash` 核对任一条目与清单一致
- [x] 1.2 校验和清单包含 NSIS 安装包与 Portable 两个产物，文件名与 `electron-builder.yml` 的 `artifactName` 一致；验证：清单条目数与 `dist/*.exe` 数量相同

## 2. 发布物料

- [x] 2.1 新增 `docs/PRIVACY.md`，说明应用不联网、不上传数据、不收集遥测、不加载远程资源；验证：文档存在，且不含用户数据、凭据或完整敏感路径
- [x] 2.2 新增 `scripts/report-licenses.mjs`，用 `npm ls --all --json` 递归解析依赖树并输出 `docs/THIRD_PARTY_LICENSES.md`（包名、版本、许可证）；验证：`npm run report:licenses` 生成文件，依赖条目数与 `npm ls --production --all --json` 一致
- [x] 2.3 在 `package.json` 增加 `report:licenses` 脚本；验证：`npm run report:licenses` 可执行并输出生成路径
- [x] 2.4 更新 `README.md` 的分发与更新章节：GitHub Releases 链接、手动更新步骤、SHA-256 核对方法、SmartScreen「更多信息 → 仍要运行」引导；验证：README 中的命令可执行、链接可访问，且不宣称自动更新能力

## 3. 真实安装 / 升级 / 卸载验收

- [x] 3.1 新增 `scripts/smoke-install.mjs`：以 `/S /D=<临时目录>` 静默安装 NSIS 安装包，用隔离 `--user-data-dir` 启动并创建密码库；验证：`npm run smoke:install` 退出码 0，输出安装路径、版本与密码库路径
- [x] 3.2 在 3.1 基础上覆盖升级：再次运行安装包后确认密码库仍可解锁、设置与最近密码库列表保留；验证：脚本断言升级后解锁成功
- [x] 3.3 在 3.2 基础上静默卸载：从 `HKCU` / `HKLM` 的 Uninstall 键读取 `UninstallString` 并以 `/S` 执行，断言密码库、设置与备份仍在原位置、Native Messaging 注册表项已删除；验证：脚本断言卸载后文件存在且注册表项不存在
- [x] 3.4 在 `package.json` 增加 `smoke:install` 脚本；验证：`npm run smoke:install` 可执行，且全程只使用临时目录，不触碰真实 `%APPDATA%`

## 4. GitHub Actions 发布工作流

- [x] 4.1 新增 `.github/workflows/release.yml`：推送 `v*` tag 时在 `windows-latest` 执行 `npm ci` → `npm run verify` → `npm run dist` → `npm run report:hashes`，并创建 Release 上传 NSIS 安装包、Portable 包与校验和清单；验证：workflow YAML 可被解析，触发条件与权限（`contents: write`）正确
- [x] 4.2 确认发布工作流不影响现有 `ci.yml`（push main / PR 仍只跑 verify + build）；验证：两个工作流的触发条件互不重叠

## 5. 交付报告与文档同步

- [x] 5.1 新增或更新交付报告，记录真实安装/覆盖升级/卸载三态的命令、结果、产物 SHA-256 与未验证项；验证：报告含可复现命令与哈希，且不含密码、凭据或真实密码库内容
- [x] 5.2 同步 `docs/product-v2/keynest2/05-发行与UI.md` 与 `docs/product-v2/keynest2/TEST_AND_RELEASE_BASELINE.md`，使文档与实现一致；验证：文档描述的命令与脚本实际存在

## 6. 集成核对

- [x] 6.1 运行 `npm run verify`，确认 typecheck、ESLint、Prettier、单元测试与 OpenSpec 校验全部通过；验证：退出码 0
- [x] 6.2 核对一次完整发布的资产清单：NSIS 安装包、Portable 包、`SHA256SUMS.txt`、版本说明、隐私政策、安全说明、第三方依赖许可证；验证：清单齐全且校验和可核对

## Workflow follow-up

- 发布前确认版本号（`2.0.0` 或 `0.3.0`）与 tag 名。
- 确认历史 Release 的保留策略（默认全部保留）。
- `npm run verify` 通过、任务全部勾选、用户确认后，用 `/openspec-archive-change` 归档并同步主规格。