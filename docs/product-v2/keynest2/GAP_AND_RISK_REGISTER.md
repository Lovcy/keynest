# KeyNest 2.0 · 缺口与风险登记（阶段 0 只读审计）

- 审计日期：2026-12-24 · 基线：`main` @ `3568484`
- 说明：按严重度排序；每条给出证据与影响。**高风险项须产品负责人确认后再进入实现。**

## A. 高风险（阻塞或需决策）

| ID | 风险 | 证据 | 影响 | 建议 |
| --- | --- | --- | --- | --- |
| R1 | 浏览器扩展 + Native Messaging 全链路不存在 | 无 `manifest.json`/host/协议代码 | 阶段 4/5 全新增；阶段 5 必须 headed browser 验收 | 单独立项，先做阶段 4 bridge |
| R2 | 迁移模块为空壳，schemaVersion 已定 2 | `src/shared/migrations/index.ts` 仅 `export {}` | 加字段（历史/回收站）需升版本并实现迁移/回滚 | 阶段 1 实现幂等迁移 + 加密备份 |
| R3 | 生产依赖 3 个漏洞 | `docs/M8-DELIVERY-REPORT.md` §6：react-router(high)、react-router-dom(moderate)、zod(high) | 需破坏性主版本升级（react-router 7 / zod 4） | 独立变更评估；当前风险面为本地恶意文件 |
| R4 | 无跨进程文件锁 | 仅 `app.requestSingleInstanceLock()`（`src/main/index.ts:29`） | 同一 vault 多实例可能互相覆盖 | 阶段 1 引入 FileLock/统一写入队列 |
| R5 | ~~产物未签名~~ **已接受（2026-12-24）** | `electron-builder.yml` | 个人开发者无企业主体，SmartScreen 提示「未知发布者」，需引导「更多信息 → 仍要运行」 | 移出 2.0 范围；取得企业主体资质后重新评估 |

## B. 中风险（需在设计中明确）

| ID | 风险 | 证据 | 影响 |
| --- | --- | --- | --- |
| R6 | 内存清理非确定性 | `Buffer.fill` 后仍可能被 GC 保留 | 托管语言固有限制，需在安全声明中说明 |
| R7 | 剪贴板清除依赖哈希匹配 | `clipboard.ts:120` | 剪贴板管理器可能保留副本 |
| R8 | 无 TOTP/非密码凭据 | `credentials.ts` 类型固定六类 | 需求 §13 待确认 |
| R9 | 扩展域名匹配逻辑缺失 | `url.ts:canonicalUrlKey` 仅用于导入冲突 | 需精确 host/IDN/HTTP 拒绝规则 |
| R10 | ~~许可证离线期限/设备数量未定义~~ **已关闭（2026-12-24）** | 无 license 代码 | 用户决定取消 Free/Pro 分档与许可证机制，阶段 7 取消 |
| R11 | 备份策略/回收站清理策略未定义 | 现有备份仅保留 3 份（`backups.ts:8`） | 业务规则待定 |
| R12 | 无崩溃上报/遥测 | 符合约束 | 需确认是否引入（默认不引入） |

## C. 低风险（打磨项）

| ID | 风险 | 证据 | 影响 |
| --- | --- | --- | --- |
| R13 | 深色主题未实现 | `App.tsx:24-27` 固定 `resolvedTheme='light'` | 需求 FR-025 主题项 |
| R14 | 响应式断点不可达 | `window.ts:9` minWidth 960 vs `global.css` 断点 | 紧凑侧栏在打包应用不触发 |
| R15 | 收藏区未虚拟化 | `HomePage.tsx:382-393` | 收藏多时页面过长 |
| R16 | 表单无字段级错误 | `CredentialFormDrawer.tsx:256-310` | 错误只显示顶部 Alert |
| R17 | 抽屉关闭即丢弃草稿 | `CredentialFormDrawer.tsx:316-327` | 误关导致编辑丢失 |
| R18 | 关闭密码库无二次确认 | `VaultShell.tsx:97-117` | 危险操作缺确认 |
| R19 | 无自动更新 | 无 `electron-updater`/`publish` 配置 | 用户需手动从 GitHub Releases 下载安装包覆盖升级；已决定移出 2.0 范围（未签名产物不宜自动更新） |

## D. 安全边界（不得放宽）

| 项 | 现状 | 证据 |
| --- | --- | --- |
| `contextIsolation` / `sandbox` / `nodeIntegration:false` / `webSecurity` | 开启 | `window-options.ts:5-12` |
| CSP `connect-src 'none'` | 强制校验 | `security.ts:49-68` |
| 导航/窗口/webview/权限拦截 | 强制 | `security.ts:86-98` |
| 密钥不出主进程 | KEK/DEK 仅在主进程内存 | `session.ts:78-80` |
| 日志脱敏 | 敏感键丢弃 | `logger.ts:210,232-234` |
| 明文不落盘 | 仅加密容器 + 会话内存 | `crypto.ts`、`vault-file.ts` |

## E. 停止条件（`01-仓库审计.md`）

| 条件 | 结果 |
| --- | --- |
| 无法确认 vault 格式/解锁密钥链/加密实现 | 未触发 |
| 旧 vault 无法备份/无法建立测试样本 | 未触发 |
| 工作区有不明用户改动 | 未触发 |
| 测试无法运行且无替代方案 | 未触发 |

**结论**：无阻塞项；R1–R5 需在对应阶段前由产品负责人确认。