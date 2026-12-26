# Proposal: 开源仓库清理与合规化

## Why

仓库已推送至 GitHub 公开仓库 `Lovcy/keynest`。发布前检查发现三类问题：

1. 版本库历史中包含内部需求文档 PDF，含真实企业内网地址、域名、品牌名与内部 AI 开发工作流说明。
2. 全部 5 个提交使用个人工作邮箱作为 author/committer，且截图残留本机用户目录路径。
3. 缺少开源必备文件（README、LICENSE、SECURITY、CHANGELOG、CI），`.gitignore` 存在缺口，文档含开发机指纹。

## What Changes

### P0 — 泄露清理（必须，含历史重写）

- 从全部历史提交中移除 `密码工作台_UI优化需求文档.pdf`，并删除工作区副本。
- 将全部提交的 author/committer 邮箱由个人工作邮箱改为 GitHub noreply 地址。
- 同步修正 `UI_DESIGN_AUDIT.md` 中对已删除 PDF 的引用。

### P1 — 截图脱敏与忽略规则

- 抹除 `docs/ui-review/welcome-recent.png` 中两处本机用户目录路径文字。
- 补全 `.gitignore`：本地代理配置、环境变量、私钥与证书、覆盖率产物、IDE 目录。
- 新增 `README.md`、`LICENSE`（MIT）、`SECURITY.md`、`CHANGELOG.md`。

### P2 — 元数据与文档合规

- 脱敏 `docs/PERFORMANCE.md`、`docs/M8-DELIVERY-REPORT.md`、`docs/benchmark-report.json` 中的 CPU/内存/OS/Node/Electron 指纹。
- 修正 `docs/artifact-hashes.json` 与 M8 报告中过时的产物名与版本号。
- 将根目录 `UI_*.md` 移入 `docs/` 并更新存活引用。
- 新增 `.github/`（CI、PR/ISSUE 模板、dependabot）、`.editorconfig`、`.nvmrc`、`docs/ui-review/README.md`。
- `package.json` 补充 `repository`、`license`、`homepage`、`bugs`、`keywords`。

## Capabilities

### New Capabilities

- `repository-hygiene`：约束仓库中允许提交的内容类型、敏感信息红线与开源必备文件清单。

### Modified Capabilities

无。本变更不改变任何运行时行为、IPC 契约、加密算法或数据格式。

## Impact

- **历史重写 + force-push**：全部 commit hash 变更，属不可逆操作，执行前已创建 `backup/pre-opensource-cleanup` 分支与 `git bundle` 备份。
- 文档、配置与元数据变更；`src/` 运行时代码零改动。
- 不影响 `npm run verify` 的 typecheck/lint/test 结果，但会新增 `openspec validate` 校验对象。