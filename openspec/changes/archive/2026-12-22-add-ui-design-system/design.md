# Design

## Context

渲染层当前是 React 18 + Ant Design 5 + Zustand，样式集中在单文件 `global.css`，主题在 `App.tsx` 的 `ConfigProvider` 中定义；没有 Less、CSS Modules 或 Tailwind。现有页面与测试对 DOM 结构有耦合（`.credential-card-head/content/footer`、`.credential-avatar`、`.credential-detail-header`、`data-testid`、按钮可访问名称）。业务数据、加解密、IPC 与主进程均不在本次改动范围。详见 `proposal.md` 与 `specs/ui-design-system/spec.md`。

## Goals / Non-Goals

**Goals:**

- 用单一 Token 源同时驱动 CSS 变量与 AntD 主题，消除三套品牌色。
- 在保留现有类名与测试锚点的前提下统一页面视觉与交互。
- 用最小状态扩展实现视图切换、未保存提醒、关闭确认与字段级校验。
- 每阶段可独立验证，最终通过 `npm run verify`。

**Non-Goals:**

- 不实现深色主题、列表分页、回收站、密码强度提示。
- 不修改 `src/main/`、`src/preload/`、`src/shared/`、数据 schema、加密、IPC。
- 不引入新的 UI 框架、图标库、远程字体或大型依赖。
- 不改变现有业务规则、排序规则、搜索索引与安全边界。

## Decisions

### 1. Token 分层：CSS 变量 + TS 常量 + ConfigProvider

新增 `src/renderer/src/theme/tokens.ts` 保存颜色与主题配置，`App.tsx` 引用它；`global.css` 的 `:root` 使用同一组值。AntD 的派生色（hover/active）需要真实色值计算，因此不能在 `ConfigProvider` token 中直接使用 `var(--...)`；TS 常量与 CSS 变量保持镜像。

替代方案：只改 CSS 变量、不建 TS 模块——无法保证 AntD 组件与自定义样式同源；只改 ConfigProvider——自定义类仍会硬编码。选择双层镜像，并用单元测试锁定关键值。

### 2. 颜色采用可访问方案 A

品牌识别色 `#B98743` 用于选中条、图标与类型标签；承载文字的主按钮使用 `#95652D`（白字 5.03:1），悬停 `#7E5424`；辅助文字 `#6B665E`（纸白底 5.23:1），侧栏辅助同值；警告文字 `#96631A`。保留规范原值作为备选记录在 `docs/UI_DESIGN_SYSTEM.md`。

替代方案：严格使用 `#B98743` 填充主按钮（白字 3.18:1）——不满足 AA，且会与现有 `#9a6326` 形成第三套值。

### 3. 共享组件用变体而非复制

`CredentialCard` 增加 `layout?: 'grid' | 'list'`，网格与列表共用同一套数据、操作菜单与账号项选择逻辑；`IconButton`、`CredentialAvatar` 保持现有 API，仅调整样式与默认头像色。避免为列表视图复制一份卡片逻辑。

替代方案：新建 `CredentialListItem`——会重复菜单、复制、快捷登录与多账号选择逻辑，长期分叉。

### 4. 视图模式放在 `ui-store` 内存态

`ui-store` 新增 `viewMode: 'grid' | 'list'` 与 `setViewMode`，不写入密码库、localStorage 或 sessionStorage；锁定/关闭时随现有筛选重置逻辑保留或重置均可，不涉及敏感数据。

替代方案：写入应用设置——需要新增设置字段与迁移，超出 UI 范围。

### 5. 未保存提醒用快照比较

抽屉打开时保存 `draft + tagNames + imageId` 的序列化快照；关闭时与当前值比较。有差异则显示“放弃修改 / 继续编辑”确认，确认后才调用父级 `onClose`。没有差异直接关闭。

替代方案：每次输入置 dirty 标记——无法处理“改回原值”的情况。

### 6. 关闭密码库使用局部确认弹窗

`VaultShell` 增加 `closeConfirmOpen` 状态与确认 Modal；确认后执行现有 `vault.close` 流程。锁定不确认（非破坏性）。不引入全局 Modal API，避免与现有 AntD `App` 上下文耦合。

### 7. 字段级校验使用 `Form.Item` 的 `validateStatus` / `help`

保留现有手动校验逻辑，但把错误按字段存入 `fieldErrors`，通过 `Form.Item` 的 `validateStatus` 与 `help` 显示；顶部仍保留保存失败等全局错误。

替代方案：改用 `Form` 的 rules 与 `name`——需要重写表单绑定与受控逻辑，风险更大。

### 8. 响应式：窗口最小宽度降到 960，紧凑断点 1080

`window.ts` 的 `minWidth` 从 1080 调整为 960；`global.css` 的紧凑侧栏断点从 960 调整为 1080，使 960–1080 区间进入图标侧栏，1080 以上保持完整侧栏。保留 `prefers-reduced-motion`。

替代方案：维持 1080 并删除断点——无法验证窄窗口布局，也不满足“窗口尺寸变化时布局正常”。

### 9. 导入导出用状态派生步骤条

`ImportPanel` 用现有 `busy`、`decrypted`、`report`、`resultStats` 派生 AntD `Steps` 当前阶段；`ExportPanel` 用 `targetPath`、密码模式与 `exported` 派生。不新增 IPC 或进度事件。

### 10. 认证页统一品牌组件

新增轻量 `BrandMark`（图标 + 产品名 + 说明），用于欢迎、创建、打开、锁定四页；侧栏保留现有品牌结构，仅调整颜色与尺寸。

## Risks / Trade-offs

- [全局换色导致视觉回归] → 分阶段落地，每阶段运行组件测试；最终用 `npm run dev` 检查宽/窄窗口截图。
- [测试依赖 DOM 结构] → 保留现有类名、`data-testid` 与按钮名称；结构调整时同步更新测试，不删除锚点。
- [AntD 派生色与 CSS 变量漂移] → Token 常量集中在 `theme/tokens.ts`，新增一致性测试。
- [降低窗口最小宽度暴露窄屏问题] → 紧凑断点与网格降列一起调整，并在 960/1080/1280 三档实测。
- [未保存提醒误触发] → 使用序列化快照比较，避免“改回原值仍提示”。
- [列表视图重复逻辑] → 用 `CredentialCard` 变体，不复制菜单与选择流程。
- [对比度修正偏离规范原值] → 在 `docs/UI_DESIGN_SYSTEM.md` 与实施报告中记录差异与理由。

## Migration Plan

1. 提交或暂存当前工作区改动，确保基线可回滚。
2. 落地 Token 与主题（不改 DOM）。
3. 按认证页/外壳 → 首页/卡片 → 详情 → 抽屉/分类标签 → 导入导出的顺序改造。
4. 每阶段运行相关测试；全部完成后运行 `npm run verify`、`npm run test:e2e` 与 `npm run dev` 手动检查。
5. 回滚策略：每个阶段保持独立可回滚的提交/变更集；不修改数据与 IPC，回滚不涉及数据迁移。

## Open Questions

无。色板、窗口最小宽度、视图切换、未保存提醒、内容宽度与认证页品牌均已按推荐方案确定。
