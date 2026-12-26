# 06 OpenSpec 路线图与 Codex/Claude Code 执行提示词

## 1. 阶段计划
| 阶段 | Change ID 建议 | 范围 | 前置 |
|---|---|---|---|
| 0 | keynest-2-audit-baseline | 只读审计、基线、风险登记 | 无 |
| 1 | keynest-2-vault-compatibility | schema、迁移、回滚、写入一致性 | 0 通过 |
| 2a | keynest-2-password-generator | 本地密码生成器（CSPRNG、字符集选项、表单入口） | 1 通过 |
| 2b | keynest-2-security-audit | 弱密码/重复/长期未更新/资料不完整本地检测 | 1 通过 |
| 2c | keynest-2-password-history | 密码历史（每凭据最近 10 条、查看/复制/恢复） | 1 通过 |
| 2d | keynest-2-trash | 回收站（软删除、恢复、永久删除、默认不自动清理） | 1 通过 |
| 3 | keynest-2-backup-center | 自动备份、验证、恢复 | 1 通过 |
| 4 | keynest-2-browser-bridge | Native Messaging、桌面服务协议 | 0/1 通过 |
| 5 | keynest-2-browser-extension | Chrome/Edge 主动填充 | 4 通过 |
| 6 | keynest-2-import-center | 导入适配器、预览和冲突处理 | 1 通过 |
| 7 | keynest-2-windows-release | Windows 安装包、发布物料、升级/卸载实测 | 发布范围功能通过 |
| 8 | keynest-2-macos-readiness | 平台抽象和 macOS 评估 | Windows 2.0 稳定 |

> 阶段 2 拆分说明（2026-12-24 用户确认）：原 `keynest-2-security-core` 拆为 2a–2d 四个独立 change，逐个提案、逐个实现、逐个归档，符合「一次只做一个可独立验证的增量」。已确认的业务规则：回收站默认不自动清理；密码历史每凭据保留最近 10 条；安全检测弱密码判定为长度 <12 或纯数字/纯字母，长期未更新为 180 天；「资料不完整」不含网址（v0.2 规定网址可空合法）；银行卡 PIN 只做空值判定，不参与弱密码/重复/长期未更新；安全中心只列风险项与数量，不评分、不分高/中/低。

> 进度：2a `keynest-2-password-generator` 已实现并归档（2026-12-24）；2b `keynest-2-security-audit` 已实现并归档（2026-12-24）；2c `keynest-2-password-history` 已实现并归档（2026-12-24，payload schema 升到 3）；2d `keynest-2-trash` 已实现并归档（2026-12-24，payload schema 升到 4）。阶段 2 完成。阶段 3 `keynest-2-backup-center` 已实现并归档（2026-12-24，备份中心 + 自动备份 + 验证 + 恢复，payload schema 不变）；阶段 4 `keynest-2-browser-bridge` 已实现并归档（2026-12-24，Native Messaging host + 只读协议 + 站点匹配，扩展本体留到阶段 5）；阶段 5 `keynest-2-browser-extension` 已实现并归档（2026-12-24，Chrome/Edge 主动填充扩展 + 真实 Chromium E2E，并修正桥接帧字节序与 Electron stdout 对齐）；阶段 6 `keynest-2-import-center` 已实现并归档（2026-12-24，Chrome/Edge/Firefox CSV 导入 + 预览 + 逐行失败报告，payload schema 不变）。下一步为阶段 7 `keynest-2-windows-release`。
>
> 范围变更（2026-12-24 用户确认）：取消原阶段 7 `keynest-2-license`（Free/Pro 分档、许可证验签、激活），商业化与授权机制移出 2.0 范围；原阶段 8 `keynest-2-windows-release`、阶段 9 `keynest-2-macos-readiness` 顺延为阶段 7、阶段 8。
>
> 范围变更（2026-12-24 用户确认）：阶段 7 取消代码签名与自动更新。个人开发者无企业主体，无法申请 OV/EV 代码签名证书；未签名产物开启自动更新等于远程代码执行通道。阶段 7 收敛为「Windows 安装包 + GitHub Releases 历史版本分发 + 发布物料 + 升级/卸载实测 + 手动更新说明」。签名与自动更新移出 2.0 范围，取得企业主体资质后单独立项。

## 2. 每个 OpenSpec change 必须包含
Proposal（问题/目标/非目标/用户价值）；Specs（能力和场景）；Design（架构/数据/安全/兼容）；Tasks（可执行任务和验收命令）；Test plan（单元/集成/E2E/人工）；Rollback；Security review。

必须遵循仓库当前安装的 OpenSpec 版本和目录约定；先检查现有 `openspec/`，不覆盖既有规范。

## 3. Definition of Done
需求与实现一致；自动化测试通过；安全检查通过；文档更新；无新增未解释警告；旧数据兼容；人工验收完成；变更摘要和回滚方式记录。

## 4. 阶段验收
- 阶段0：核心模块有源码证据；测试可复现；不改业务代码。
- 阶段1：旧版 vault 可读取；迁移前加密备份；失败原文件不变；迁移后 CRUD/导出/重启正常。
- 阶段2：CSPRNG；历史加密；回收站关系正确；安全检测本地；日志扫描无秘密。
- 阶段3：备份不与写入竞争；文件可验证；恢复失败不覆盖原库；权限/空间错误覆盖。
- 阶段4：协议版本和 schema；来源 allowlist；锁定拒绝；超时/非法消息安全失败。
- 阶段5：Chrome/Edge headed browser 验收；主动填充；精确域名；无明文持久化。
- 阶段6：导入先预览；默认只新增；重复处理清楚；失败记录不丢失。
- 阶段7：真实安装/覆盖升级/卸载不删 vault；GitHub Release 附校验和与发布物料；手动更新路径可用。
- 阶段8：macOS 平台抽象与可行性结论；不阻塞 Windows 2.0 发布。

## 5. 可直接复制给 Codex / Claude Code 的总控提示词

你现在担任 KeyNest 2.0 的产品架构师、安全工程师和资深桌面端开发工程师。

目标：基于当前仓库实现本地优先密码管理器 + Chrome/Edge 用户主动填充；Windows 首发、macOS 后续；使用 OpenSpec 分阶段实施。

请先阅读本目录所有实施文档。强制遵守：
1. 先理解后开发。先检查仓库目录、分支、git status、OpenSpec、README、架构、依赖、测试。
2. 现状以源码为准。本方案中的技术栈和算法名不是事实证据；必须定位真实实现。若真实仓库采用其他架构，更新审计结论并适配，不得强制迁移。
3. 第一轮只执行阶段0只读审计。不得修改业务代码、依赖、加密参数、vault 文件或既有配置。只允许安全运行现有测试和静态检查。
4. 必须追踪 vault 创建/解锁/读取/写入/锁定调用链；KDF、密钥层级、AEAD、AAD、随机数、内存清理；CRUD、导入导出、备份、扩展、bridge；测试、CI、打包和更新。
5. 若涉及旧 vault 格式、密钥/加密、备份策略、回收站清理或浏览器域名匹配而信息不明确，先向用户提问，不得猜测。
6. 不得擅自更换 KDF、AEAD、密钥层级、AAD、nonce 规则和文件格式；不得将主密码、密钥、凭据或 TOTP secret 发往远端；不得把秘密写日志/遥测/crash report/扩展持久化存储。
7. 不得 reset、clean 或覆盖用户未提交改动。一次只执行一个获批阶段。
8. 每个结论引用文件路径、符号和测试证据；没有真实 headed browser 验收，不得声称扩展填充链路完成。

第一轮唯一任务：完成阶段0审计，输出技术栈/目录、vault 完整调用链、加密实现证据、模块清单、测试构建基线、复用/修改/新增矩阵、风险清单、OpenSpec 阶段依赖图和待用户决策问题。完成后停止，不开始阶段1或任何业务开发，等待用户批准。

后续每阶段：先创建独立 OpenSpec proposal/spec/design/tasks；展示计划并等待批准；再实现最小可用切片；运行测试和安全检查；更新文档；汇报变更文件、测试结果、风险和回滚方法；停止等待下一阶段批准。

禁止一次性重写项目、审计前改加密、未经批准新增云同步、引入商业授权/许可证机制、或在没有实际测试时声称功能完成。
