# Tasks

## 1. 备份与规格

- [x] 1.1 创建 `backup/pre-opensource-cleanup` 分支并导出 `git bundle` 到仓库外
- [x] 1.2 创建 OpenSpec change `cleanup-opensource-exposure`（proposal / design / tasks / spec）

## 2. P0 — 泄露清理

- [x] 2.1 从工作区删除 `密码工作台_UI优化需求文档.pdf`
- [x] 2.2 用 git plumbing 逐提交重建历史：移除 PDF 并替换全部提交邮箱
- [x] 2.3 校验重写结果：PDF 零命中、邮箱全部为 noreply、提交数与 message 不变
- [x] 2.4 修正 `UI_DESIGN_AUDIT.md` 中对已删除 PDF 的引用

## 3. P1 — 截图脱敏与忽略规则

- [x] 3.1 覆盖 `docs/ui-review/welcome-recent.png` 中两处本机路径
- [x] 3.2 补全 `.gitignore`（本地代理配置、环境变量、私钥证书、覆盖率、IDE 目录）
- [x] 3.3 新增 `README.md`
- [x] 3.4 新增 `LICENSE`（MIT）
- [x] 3.5 新增 `SECURITY.md` 与 `CHANGELOG.md`

## 4. P2 — 元数据与文档合规

- [x] 4.1 脱敏 `docs/PERFORMANCE.md` 与 `docs/M8-DELIVERY-REPORT.md` 的机器指纹
- [x] 4.2 脱敏 `docs/benchmark-report.json` 的 environment 字段
- [x] 4.3 标注 `docs/artifact-hashes.json` 与 M8 报告的产物名、Electron 版本时序差异
- [x] 4.4 将根目录 `UI_*.md` 移入 `docs/` 并更新全部引用
- [x] 4.5 新增 `.github/`（CI、PR/ISSUE 模板、dependabot）
- [x] 4.6 新增 `.editorconfig`、`.nvmrc`、`docs/ui-review/README.md`
- [x] 4.7 `package.json` 补充 `repository`、`license`、`homepage`、`bugs`、`keywords`

## 5. 验证与发布

- [x] 5.1 全仓库敏感信息扫描（内部域名、内网 IP、机器型号、个人邮箱）
- [x] 5.2 执行 `npm run verify`
- [x] 5.3 force-push 重写后的 `main`
- [x] 5.4 汇报改动文件、命令、真实结果与剩余风险
- [x] 5.5 二次重写：清除 2 个提交的个人邮箱与旧提交机器指纹，断言 tree 不变
- [x] 5.6 变基 3 个 dependabot 分支并重建 PR #2 头分支
- [x] 5.7 从 GitHub 全新 clone 复核公开仓库内容

## Workflow follow-up

- 用户确认后使用 `openspec-archive-change` 归档并更新主 specs。