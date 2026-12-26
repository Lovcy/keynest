# Design

## 决策

### 历史重写使用 git plumbing

环境无 bash/sh，`git filter-branch` 与 `git filter-repo` 均不可用。改用 Node.js 驱动 git plumbing 逐提交重建：

1. 以 `git rev-list --reverse --topo-order dfe50a7`（重写前的 `main` 顶端，即备份分支指向的提交）取得提交序列，维护旧 hash 到新 hash 的映射。
2. 对每个提交：`git read-tree <tree>` 载入临时索引，`git rm --cached --ignore-unmatch -- 密码工作台_UI优化需求文档.pdf` 移除目标路径；若该提交含 `docs/ui-review/welcome-recent.png`，用 `git update-index --cacheinfo` 指向脱敏后的新 blob。随后 `git write-tree` 生成新 tree。
3. 用 `git commit-tree` 重建提交，通过 `GIT_AUTHOR_EMAIL` / `GIT_COMMITTER_EMAIL` 把个人工作邮箱替换为 GitHub noreply 地址，并用 `-p` 指向映射后的新父提交。
4. 全部重建完成后 `git update-ref refs/heads/main <new> <old>` 原子切换分支，再 force-push。

该方案不依赖 shell，且只改动目标路径、截图 blob 与身份行，其余 commit message、时间戳与 tree 结构保持不变。

### 截图脱敏采用原位覆盖

`docs/ui-review/welcome-recent.png` 中两处最近密码库路径含本机用户名。以纯白矩形覆盖文字区域（x=505..783，y=434..461 与 y=478..505），再用同色（#8C877E）与同字号绘制占位文本 `C:\Users\...\AppData\Local\Temp\...`。占位文本保留原有截断语义，不暴露任何真实路径片段，且不影响右侧“使用”按钮（x≥787）。

### 文档移动保留归档引用有效

根目录 `UI_*.md` 移入 `docs/`。存活引用（`UI_DESIGN_AUDIT.md`、`UI_DESIGN_SYSTEM.md`、`UI_IMPLEMENTATION_REPORT.md`）同步更新为 `docs/` 相对路径；归档 change `2026-12-22-add-ui-design-system` 中的引用一并更新，避免死链。归档仅修正路径，不改变规格内容。

### 机器指纹改为环境无关描述

`docs/PERFORMANCE.md`、`docs/M8-DELIVERY-REPORT.md`、`docs/benchmark-report.json` 中的 CPU 型号、内存容量、OS 构建号改为通用描述（如“Windows 11 x64”“12 代 Intel Core i7 级别，20 线程”“32 GB”）。性能数值本身保留，因为它们是测量结果而非身份信息。

### 历史产物名与版本号保留并标注

`docs/artifact-hashes.json` 的 `generatedAt` 与 M8 报告日期均为 2026-12-19，当时的品牌为 `PasswordWorkbench`、Electron 为 `45.8.1`，与当前 `electron-builder.yml` 的 `KeyNest-*`、`package.json` 的 `^45.8.2` 并不矛盾，而是两次后续变更（12-21 升级 Electron、12-23 更名）造成的时序差异。

因此保留原始文件名、体积与 SHA-256，不改写为 `KeyNest-*`（否则哈希会指向不存在的产物），并在 `artifact-hashes.json` 的 `note` 字段与 M8 报告“产物”节注明：更名后的产物需重新构建并更新清单。`docs/PERFORMANCE.md` 的运行环境表保留测量时的 Electron/Chromium 版本，另加版本说明指向 2026-12-22 的复测结果。

### 二次重写：身份与机器指纹全历史清除

首次重写后复查发现两处残留：

1. `6ffcf94`、`73baf37`（旧历史中的两个清理提交）的 author/committer 仍是本机 git 配置的个人工作邮箱（具体值不在此记录；已全部替换为 GitHub noreply 地址）。
2. 旧提交的性能文档与基准 JSON 仍含 CPU 型号、Windows 构建号、内存容量等机器指纹（具体值不在此记录；已统一替换为通用描述）。

因此对全部 7 个提交再做一次 plumbing 重写：逐提交用 `git grep` 定位命中的 blob，替换为与 HEAD 一致的脱敏文本；同时把 author/committer 统一为 `felix <Lovcy@users.noreply.github.com>`，保留原始时间戳与 message。重写后断言新 HEAD 的 tree 与重写前完全一致（`3b5dc90`），确认只改身份行与文档文本，工作区内容零变化。

### dependabot 分支与 PR 引用

远程 4 个 dependabot 分支/PR 基于旧 `main`，会重新暴露旧历史。处理方式：

- 3 个仍存在分支的 PR（#1 setup-node、#3 production-dependencies、#4 development-dependencies）用 `git rebase --onto main 6ffcf94 <branch>` 变基到新 `main` 后 force-push，committer 同样改为 noreply。
- PR #2（actions/checkout）的头分支已被删除，重建为 `dependabot/github_actions/actions/checkout-7` 并推送到新 `main` 之上。
- `refs/pull/*/head` 由 GitHub 维护，已关闭 PR 的引用不会随分支推送更新，仍指向旧提交。这是 GitHub 的固有限制，无法通过 git 命令删除；如需彻底清除，需联系 GitHub Support 清理 `refs/pull/*`。

## 风险

- **force-push 不可逆**：全部 commit hash 变更。执行前已创建 `backup/pre-opensource-cleanup` 分支与 `git bundle` 备份到仓库外目录。
- **noreply 地址无法关联提交**：GitHub noreply 需带数字 ID 才能自动关联账号；本次使用 `<username>@users.noreply.github.com` 形式，提交将显示为未关联作者，但不泄露邮箱。
- **截图占位文本为绘制而非原始渲染**：字体为 Segoe UI 13px，与原图存在细微差异，属可接受范围内。
- **归档 change 被修改**：仅路径字符串，不影响 `openspec validate` 结构校验。
- **`refs/pull/*` 仍暴露旧历史**：已关闭 PR 的引用指向重写前的提交，含旧邮箱与机器指纹。普通 clone 不受影响（只拉取 `refs/heads/*`），但显式 `git fetch origin refs/pull/N/head` 可取回。需 GitHub Support 清理。
- **`docs/benchmark-report.json` 与 `PERFORMANCE.md` 数值不一致**：前者为 2026-12-22 复测（310.4 / 28.0 ms），后者仍写 2026-12-19 首轮（327.9 / 32.8 ms）。本次仅脱敏，不重跑基准，因此保留差异并在文档中标注。

## 测试策略

- 历史重写后执行 `git log main --name-status` 确认 PDF 不再出现，`git log main --format=%ae` 确认邮箱已全部替换，`git rev-parse main:docs/ui-review/welcome-recent.png` 确认截图为脱敏版本。
- 截图脱敏后目视检查原用户名区域，确认无残留文字且不影响右侧按钮。
- `git grep` 全仓库扫描内部域名、内网 IP、机器型号、个人邮箱，确认零命中。
- 二次重写后再次执行 `git log main --format=%ae`（仅一条 noreply）、`git grep` 全历史扫描机器指纹关键词（零命中）、`git rev-parse main^{tree}` 与重写前比对一致。
- 从 GitHub 全新 clone 验证：7 个提交、单一 noreply 邮箱、PDF 零命中、截图 blob 为脱敏版。
- `npm run verify` 全量通过（typecheck + lint + format:check + test + openspec validate）。
- 不改动 `src/`，因此不新增单元测试；`repository-hygiene` 规格以仓库扫描命令作为验收方式。