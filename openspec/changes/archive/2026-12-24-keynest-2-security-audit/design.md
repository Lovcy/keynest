# Design

## Context

现有 payload 为 `schemaVersion: 2`，结构是 `vault / categories / tags / images / credentials`；密码与 PIN 都存放在 `CredentialItem.password`，PIN 通过 `Credential.type === 'bank-card'` 区分。`CredentialItem.updatedAt` 是账号项级时间戳，`Credential.updatedAt` 是凭据级时间戳。

渲染层已有纯函数先例：`src/shared/search.ts` 直接在 renderer 内对 payload 建索引，不经过 IPC。安全检测与搜索同构，都是「读 payload → 纯函数 → 渲染结果」。

侧边栏 `VaultShell.tsx` 已有 `/vault` 与 `/vault/settings` 两个入口，路由集中在 `App.tsx`。

## Goals / Non-Goals

**Goals:**

- 检测逻辑作为 `src/shared/` 纯函数实现，输入 payload 与当前时间，输出可断言的风险报告。
- 检测完全离线，不新增 IPC 通道、不新增依赖、不改 payload schema。
- 风险项可点击跳转到对应凭据详情，复用既有详情页。
- 大库下界面保持可响应。

**Non-Goals:**

- 不做评分、百分比或高/中/低风险等级。
- 不做密码强度预估、泄露库比对、TOTP 健康度、密码字典匹配。
- 不自动修复：不自动改密码、不自动替换弱密码。
- 不持久化检测结果；每次进入页面按当前 payload 重新计算。
- 不把「缺少网址」判为风险（v0.2 规定网址可空合法）。
- 不对银行卡 PIN 做弱密码、重复、长期未更新判定（只做空值判定）。

## Decisions

### D1. 检测放 `src/shared/security-audit.ts`，签名 `auditPayload(payload, now)`

- 输入 `VaultPayload` 与 `now: number`（毫秒时间戳，便于测试注入固定时间），输出 `SecurityAuditReport`。
- 理由：与 `search.ts` 同构，纯函数可在 `src/shared/` 单测覆盖全部规则分支；`now` 注入避免测试依赖真实时钟。
- 备选：放在主进程。放弃，因为 payload 已在渲染进程内存中，跨进程往返无收益且违反「渲染层纯函数」先例。

### D2. 风险类型是固定常量，报告是扁平列表 + 分类计数

```ts
type SecurityRiskKind = 'weak-password' | 'reused-password' | 'stale-password' | 'incomplete'
interface SecurityRisk {
  credentialId: string
  credentialName: string
  itemId: string | null      // 凭据级风险（无账号项）为 null
  itemName: string
  kind: SecurityRiskKind
}
interface SecurityAuditReport {
  risks: SecurityRisk[]
  counts: Record<SecurityRiskKind, number>
}
```

- 理由：扁平列表让 UI 可以按类型分组或平铺，计数由同一份数据推导，不会出现「计数与列表不一致」。
- 同一账号项命中多个类型时产生多条 `SecurityRisk`，计数各加一（与 spec 一致）。

### D3. 弱密码规则：长度 < 12，或只含数字，或只含字母

- 判定对象是 `item.password`，且 `credential.type !== 'bank-card'`。
- 空密码不判为弱密码（由「资料不完整」覆盖），避免同一问题重复计数。
- 理由：规则简单、可解释、无外部依赖；纯数字/纯字母即使很长也属于可预测模式。
- 备选：引入 zxcvbn 等强度库。放弃，新增依赖且体积大，与「不评分」的定位冲突。

### D4. 重复密码用分组计数，不两两比较

- 遍历所有非银行卡账号项，按 `password` 分组；组内条目数 ≥ 2 时，组内每一项都产生一条 `reused-password`。
- 空密码跳过。
- 理由：O(n) 一次遍历，避免 O(n²)；「所有涉及项都标记」比「只标记后出现的」更符合用户预期。

### D5. 长期未更新用 `item.updatedAt`，阈值 180 天

- `now - Date.parse(item.updatedAt) >= 180 * 24 * 60 * 60 * 1000` 时标记。
- `Date.parse` 失败或结果为未来时间时不标记（防御异常数据）。
- 银行卡 PIN 不参与。
- 理由：密码存在账号项上，账号项级时间戳才是密码的最后变更时间。

### D6. 资料不完整三项：无账号项、用户名为空、密码为空

- 无账号项是凭据级风险，`itemId` 为 `null`。
- 银行卡 PIN 为空按「密码为空」判定（PIN 存在 `password` 字段）。
- 网址为空不判定（v0.2 数据模型允许空网址）。
- 理由：与用户确认的口径一致，避免把合法数据标成问题。

### D7. 页面：独立路由 `/vault/security` + 侧边栏入口

- 新增 `SecurityAuditPage`，按风险类型分组展示「类型 / 数量 / 风险项列表」。
- 每个风险项渲染为可点击行，点击 `navigate('/vault/credentials/<id>')`。
- 结果用 `useMemo` 依赖 `payload`，payload 变化时重算。
- 列表使用 `@tanstack/react-virtual`（仓库已有依赖）做行虚拟化，避免 5000 凭据 × 200 账号项规模下一次性渲染。
- 理由：02-产品需求.md 的信息架构把「安全中心」列为一级项；虚拟化与首页列表既有做法一致。

### D8. 不评分、不写日志、不联网

- 报告只含计数与风险项，不含分数。
- 检测函数不 import logger，不发起请求。
- 理由：与 spec 的「不夸大风险」和「完全本地」一致；`password-generator-safety.test.ts` 的静态扫描模式可复用为回归断言。

## Risks / Trade-offs

- **弱密码规则是启发式，会误报 11 位强密码** → 文案明确「仅供参考，不构成安全结论」；规则常量集中，后续可调整。
- **重复密码检测需要比较明文** → 只在渲染进程内存中比较，不持久化、不写日志、不进 IPC。
- **180 天阈值硬编码** → 作为 `src/shared/security-audit.ts` 导出常量，后续若要可配置属于独立变更。
- **大库渲染压力** → 行虚拟化 + `useMemo`；风险项数量本身受 payload 上限约束。
- **检测每次进入页面重算** → 纯函数 O(n)，5000 凭据规模下开销可忽略；不做缓存以避免脏数据。

## Migration Plan

无数据迁移。本变更不改变 payload schema、容器格式与设置文件结构；已有 `.vault` 文件无需迁移。回滚只需移除路由、页面与纯函数模块。

## Open Questions

无。评分、分级、PIN 口径、资料不完整定义均已与用户确认并写入 spec。