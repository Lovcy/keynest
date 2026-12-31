# KeyNest 后续四项核心功能 · 路线图

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **上游依据**：`REQUIREMENTS.md` v0.2、`TECHNICAL_DESIGN.md` D18 与文末「v0.2 需求修订」、`AGENTS.md`

---

## 1. 总体原则

1. **严格串行**：一次只做一个可独立验证的增量，禁止并行开发多个功能。
2. **先分析后开发**：每个阶段先审计源码、写需求与技术设计、创建 OpenSpec change、经用户确认后再实现。
3. **不重复造轮子**：先确认现有实现，禁止重复开发已有功能。
4. **不放宽安全边界**：`AGENTS.md` §1 的禁止项与 §5 的安全规范在任何阶段都不得突破。
5. **不擅自推进**：前一阶段存在 P0/P1 阻断问题时不得进入下一阶段；未经用户确认不得推进。

---

## 2. 阶段划分

| 顺序 | 功能 | 优先级 | 状态 |
| --- | --- | --- | --- |
| 第一阶段 | 多密码库管理（Multi-Vault Management） | P0 | 需求分析已完成，待开发 |
| 第二阶段 | 多密码管理器数据导入（Multi-Manager Import） | P0 | 未开始 |
| 第三阶段 | 系统托盘（System Tray） | P1 | 未开始 |
| 第四阶段 | 浏览器智能填充（Smart Autofill） | P0 | 未开始 |

---

## 3. 第一阶段 · 多密码库管理

**目标**：在一个客户端内管理多个相互独立的密码库。

**关键决策**：单活动会话 + 库清单 + 切换器；不修改 `.vault` 容器格式。

**文档**：`docs/features/multi-vault/`

**主要风险**：导出覆盖其他库（R1）、切换丢失未保存修改（R2）。

**退出条件**：`npm run verify` 与 `npm run test:e2e` 全绿；验收报告经用户确认。

---

## 4. 第二阶段 · 多密码管理器数据导入

**目标**：支持从 Bitwarden、1Password、LastPass、KeePass/XC、Chrome、Firefox 等迁移数据。

**前置依赖**：无（与第一阶段解耦）。

**已知现状**：现有 `src/shared/import/` 只支持 Chrome / Edge / Firefox 导出的固定格式 CSV，按列名映射、忽略未知列，不接受任意 CSV 的字段映射。

**待确认**：实际支持范围必须依据格式资料、现有数据模型与测试样本确定；新增来源需用户再次确认（`AGENTS.md` §1 已就 CSV 例外作出限定）。

**关键设计点**：统一导入转换层、来源识别、导入预览、字段映射、重复数据处理策略、导入报告、导入前备份与回滚。

---

## 5. 第三阶段 · 系统托盘

**目标**：Windows 系统托盘支持，关闭窗口不退出程序。

**已知现状**：`src/main/index.ts:190` 的 `window-all-closed` 直接 `app.quit()`；无 `Tray` 使用。

**关键设计点**：托盘图标与状态、右键菜单（按应用状态动态显示）、窗口关闭行为、开机启动（需用户主动配置）、退出时敏感数据清理。

**安全边界**：最小化到托盘 ≠ 锁定密码库；托盘菜单不得展示密码；系统锁屏/休眠仍需触发自动锁定。

---

## 6. 第四阶段 · 浏览器智能填充

**目标**：把现有手动填充扩展升级为智能填充。

**已知现状**：

- 扩展为 MV3（`extension/public/manifest.json`），含 popup 与 content script。
- Native Messaging host 复用主程序可执行文件，经命名管道与主实例通信。
- 协议 `protocolVersion = 1`，消息类型：`PING`、`GET_VAULT_STATUS`、`GET_MATCHES`、`GET_FILL_DATA`、`GET_TAGS`、`SAVE_CREDENTIAL`。
- 站点匹配为 `src/shared/site-matching.ts` 纯函数：scheme 相等 + hostname 精确相等 + 有效端口相等，**不使用 `endsWith`、不做子域继承**。
- 锁定门禁：非 `unlocked` 一律 `E_LOCKED`。
- `SAVE_CREDENTIAL` 不落盘，转发给桌面端界面执行。

**关键设计点**：网站智能识别、登录表单识别、用户主动触发的智能填充、多账号选择、保存新密码、密码更新检测。

**安全边界（本阶段最高级别）**：扩展不得读取 `.vault`、不得持有主密码/KEK/DEK；所有密码获取必须经主进程；主进程必须再次校验站点匹配；必须防止仿冒域名、跨站填充、iframe 越权与消息重放；采用最小化浏览器权限。

---

## 7. 每阶段的固定流程

```
1. 审计当前源码与既有 spec
2. 编写 REQUIREMENTS.md
3. 编写 TECHNICAL_DESIGN.md
4. 编写 DATA_MODEL.md（如涉及数据结构）
5. 编写 SECURITY_REVIEW.md
6. 编写 TEST_PLAN.md
7. 创建 OpenSpec change（/openspec-propose）
8. 等待用户确认
9. 实现 + 单元/集成/E2E 测试
10. 运行 npm run verify（必须全绿）
11. 安全审计与回归测试
12. 输出 ACCEPTANCE_REPORT.md
13. 用户确认验收后归档 OpenSpec change
14. 进入下一阶段
```

---

## 8. 全局禁止项（任何阶段）

- 服务端、在线/本地数据库、云同步、多人协作。
- 账号注册/登录、权限体系、遥测、崩溃上报、自动更新、远程配置。
- 浏览器扩展自动填充、提交表单、静态 content script。
- 任意 CSV 的字段映射（仅固定来源格式）。
- 网络请求库、远程字体、CDN、在线图标。
- 第三方密码学实现（只用 Node 官方 `crypto`）。
- 明文存储或明文记录密码、PIN、卡号、持卡人、备注。
- 把主密码、KEK、DEK 暴露给渲染进程或扩展。
- 未经用户批准创建 Git commit 或 push；未经批准发布正式版本。
