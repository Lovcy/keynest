# Design

## Context

见 `proposal.md` 的 Why。当前 `CredentialCard` 只被 `HomePage` 使用，但 `.home-shell`、`.home-header` 与 `.credential-grid` 被首页、详情页和设置页共用；工作区已有一轮未提交的黄铜主题与 `VaultShell` 改造，需要在其上增量修改。首页主列表使用 `useWindowVirtualizer`，卡片高度会影响滚动估算。

## Goals / Non-Goals

**Goals:**

- 在不改变 `Credential` 数据字段和任何业务操作结果的前提下，完成卡片三段式视觉重构。
- 卡片信息可在长名称、多标签、空网址、空 `lastUsedAt` 下保持稳定布局。
- 搜索筛选、三个首页区块和虚拟列表共享一致网格，宽屏最多 3 列。
- 卡片支持键盘焦点、Enter/Space 进入详情，并保持操作按钮冒泡隔离。

**Non-Goals:**

- 不新增排序控件、独立“查看全部”路由或区域搜索。
- 不显示完整 URL、备注、用户名、密码、PIN 或完整卡号。
- 不修改 IPC、Zustand 状态结构、加解密、剪贴板、导入导出、安全配置。
- 不调整详情页、设置页或左侧导航的布局；不改动 44px 卡片头像尺寸。

## Decisions

### 1. 卡片结构

`CredentialCard` 改为 `.ant-card-body` 内纵向三段：

1. 头部：`CredentialAvatar`（保持 44px）+ 单行省略名称 + 操作区。
2. 内容：低饱和 chip 行（类型、分类、最多 2 个标签、`+N`、搜索命中项）+ 一行非敏感摘要。
3. 底部：`margin-top: auto` 推到底部，上方细分割线，左侧账号项数量，右侧最近使用时间。

卡片使用 `min-height: 196px`，所有文本行固定单行省略，底部固定对齐。选择最小高度而非硬 `height`，避免高 DPI/字体缩放下裁切内容；由于每张卡片结构相同且文本不换行，同排高度保持一致。

### 2. 最近使用时间

新增 `src/renderer/src/lib/format.ts` 的 `formatRelativeTime(value, now)`：

- `null` 或无法解析 → `从未使用`
- 小于 1 分钟 → `刚刚`
- 小于 1 小时 → `N分钟前`
- 小于 1 天 → `N小时前`
- 小于 30 天 → `N天前`
- 更早 → `YYYY-MM-DD`

使用纯函数便于固定 `now` 做单元测试；不新增依赖，不使用 `Intl.RelativeTimeFormat`，避免环境差异。卡片只在渲染时计算，不引入定时刷新。

### 3. 操作分组

- 有有效网址时常驻“打开网站”；“收藏”始终常驻；第三个入口为“更多操作”。
- 置顶移入“更多操作”菜单，与复制字段、快捷登录并列，用 `divider` 分组；菜单仍复用现有 `handleMenuClick`。
- 所有操作仍包在阻止冒泡的容器内；卡片主体保留原有 `navigate` 行为。
- 选择“常驻打开 + 收藏，置顶进更多”而不是“收藏 + 置顶常驻”，因为打开网站是卡片最高频外部动作，且与需求参考图一致。

### 4. 网格与虚拟列表

- 以主列表容器宽度计算列数：`floor((width + gap) / (288 + gap))`，并 `Math.min(3, ...)`，保证宽屏优先 3 列、窄屏自然降列。
- `gap` 为 16px；预览区块复用同一 `gridColumns`，避免三套网格规则。
- 虚拟列表 `estimateSize` 调整为 212（卡片约 196 + 16 间距）；`measureElement` 继续按真实高度校正。
- 工作台外壳 `.vault-main` 是实际滚动容器，因此主列表使用 `useVirtualizer` 并以 `.vault-main` 为 `getScrollElement`，而不是继续使用 `useWindowVirtualizer`；排序、数据范围和每行列数逻辑不变。
- 容器尚未挂载或无法测量高度时（例如 jsdom 测试环境）回退为普通网格渲染；真实窗口中容器有高度时仍使用虚拟列表。该回退只影响测量不可用的场景，不改变排序或数据。
- 工作台内容上限提高到 1280px（仅 `.home-page`），减少宽窗口右侧无效留白；详情页与设置页仍使用原有 1080px 外壳。

### 5. 搜索筛选与区域标题

- 搜索框与筛选器使用 AntD `size="large"`（40px）；搜索框独占一行、宽度 100%，筛选器另起一行并 `flex-wrap`，窄窗口继续换行。
- 区域标题增加图标和说明文字；图标 `aria-hidden`，不改变标题可访问名称；保留 `data-testid` 与“搜索结果”文案，避免影响现有测试和性能基准。
- 保留“我的收藏”区块及其数据范围。

### 6. 样式作用域

- 新样式限定在 `.home-page` 与 `.credential-card` 内；`.home-shell`、`.home-header` 的共享规则不扩大修改。
- 卡片悬停 `translateY(-1px)` + 轻微阴影，过渡 160ms；`prefers-reduced-motion` 已有全局覆盖。
- 卡片 `tabIndex={0}`，`onKeyDown` 在 `event.target === event.currentTarget` 时处理 Enter/Space；`:focus-visible` 使用 2px 黄铜轮廓。未添加 `role`，避免卡片内嵌套按钮产生无效 ARIA 结构。

## Risks / Trade-offs

- [置顶入口从常驻图标移入更多菜单，发现性下降] → 菜单使用清晰文案并保留图标；用户已确认接受。
- [固定信息行在高倍字体下可能显得拥挤] → 使用最小高度和单行省略，而不是硬高度裁切；保留名称/摘要的 `title` 完整提示。
- [修改 `.credential-grid` 影响首页三个区块] → 这是预期统一；详情页和设置页不使用该网格类。
- [虚拟列表估算高度变化] → 保留 `measureElement`，以实际 DOM 高度校正；回归性能与滚动测试。
- [现有未提交 UI 改造被覆盖] → 只做局部增量编辑，不回退 `VaultShell`、`IconButton`、黄铜主题等既有工作。

## Migration Plan

无数据或接口迁移。实施后运行 `npm run verify`；若出现视觉回归，回滚本次渲染层与样式文件即可，不影响已保存的凭据数据。

## Open Questions

无。地址行显示域名/类型摘要、置顶进入更多菜单、不新增“查看全部”已确认。
