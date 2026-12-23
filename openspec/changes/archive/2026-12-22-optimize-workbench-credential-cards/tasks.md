# Tasks

## 1. 最近使用时间格式化

- [x] 1.1 新增 `src/renderer/src/lib/format.ts`，实现 `formatRelativeTime`，覆盖空值、刚刚、分钟、小时、天和日期边界；新增单元测试并运行 `npm run test -- src/test/unit/renderer/format.test.ts`

## 2. 凭据卡片重构

- [x] 2.1 将 `CredentialCard` 改为头部/内容/底部三段式，展示账号项数量与最近使用时间，保留名称、类型、分类、标签、`+N`、地址摘要、卡号末四位和搜索命中项；更新 `home-credentials.test.tsx` 并运行 `npm run test -- src/test/unit/renderer/home-credentials.test.tsx`
- [x] 2.2 将置顶移入“更多操作”菜单，保留“打开网站”“收藏”常驻和全部既有复制/快捷登录入口；补充 `credential-actions.test.tsx` 断言并运行 `npm run test -- src/test/unit/renderer/credential-actions.test.tsx`
- [x] 2.3 为卡片增加键盘焦点、Enter/Space 进入详情和操作按钮冒泡隔离；补充键盘测试并运行 `npm run test -- src/test/unit/renderer/home-credentials.test.tsx src/test/unit/renderer/credential-actions.test.tsx`

## 3. 工作台布局

- [x] 3.1 调整搜索框与类型/分类/标签筛选为 40px 高度、同一工具栏响应式换行；为“我的收藏”“最近使用”“全部凭据”增加标题说明并保留现有 `data-testid` 与“搜索结果”文案；运行 `npm run test -- src/test/unit/renderer/home-page.test.tsx src/test/unit/renderer/home-search.test.tsx`
- [x] 3.2 将首页三个网格统一为最多 3 列、最小约 288px、间距 16px，并调整虚拟列表行高估算；运行 `npm run test -- src/test/unit/renderer/home-search.test.tsx` 验证区块数量、排序和搜索行为不变
- [x] 3.3 将主列表虚拟滚动切换到 `.vault-main` 容器，并在容器高度不可测量时回退普通网格；更新性能用例的滚动目标，运行 `npm run benchmark` 验证 500 条凭据可滚动到末尾且渲染行数受控

## 4. 视觉样式与可访问性

- [x] 4.1 在 `global.css` 中增加 `.home-page` 与 `.credential-card` 局部样式：196px 最小高度、18px 内边距、12px 圆角、低饱和标签、底部细分割线、悬停轻微上浮和 `focus-visible` 轮廓；运行 `npm run lint` 与 `npm run format:check`
- [x] 4.2 运行 `npm run dev`，在宽窗口与窄窗口检查长名称、多标签、空网址、银行卡和空最近使用场景，并保存改造前后截图；确认无横向溢出、卡片高度一致、详情页与设置页无样式回归

## 5. 集成回归

- [x] 5.1 运行 `npm run verify`，确认 typecheck、lint、格式检查、单元测试与 OpenSpec 校验全部通过
- [x] 5.2 运行 `npm run build`，确认生产构建成功
- [x] 5.3 运行凭据相关 E2E 与性能用例（至少 `src/test/e2e/credentials.spec.ts`，条件允许时运行 `src/test/e2e/performance.spec.ts`），确认卡片选择器、收藏按钮、搜索与虚拟滚动未回归
- [x] 5.4 汇总变更文件、检查命令与真实结果、未覆盖项和截图，向用户汇报

## Workflow follow-up

- 用户确认后归档 `optimize-workbench-credential-cards`，并同步主规格。
