@AGENTS.md

# Claude Code 项目说明

本项目的完整开发约束见 `AGENTS.md`（上方导入）。开始任何任务前先阅读：

1. `docs/REQUIREMENTS.md`（v0.2 需求与验收标准）
2. `docs/TECHNICAL_DESIGN.md` 文末 “v0.2 需求修订” 节
3. `AGENTS.md`（分层与目录、增量开发、单元测试、verify 门禁、安全边界）

> `docs/` 随仓库一起维护。若某个文档缺失，以 `AGENTS.md` 与现有代码为约束来源。

核心要求：一次只做一个可验证增量；先补测试；完成前必须运行 `npm run verify`。
