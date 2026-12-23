# Tasks

## 1. 基线准备

- [x] 1.1 检查工作区已暂存改动与测试基线，运行 `npm run typecheck` 与 `npm run test`，记录当前结果
- [x] 1.2 阅读并记录受 UI 结构影响的测试锚点（`.credential-card-*`、`.credential-avatar`、`.credential-detail-header`、`data-testid`、按钮名称），形成变更清单

## 2. 设计 Token 与主题

- [x] 2.1 新增 `src/renderer/src/theme/tokens.ts`，定义颜色、字体、间距、圆角、阴影常量并由 `App.tsx` 引用，验证 `npm run typecheck` 通过
- [x] 2.2 更新 `global.css` 的 `:root` 变量到统一色板，移除主按钮、命中标签、阴影的硬编码颜色，验证 `npm run lint` 通过
- [x] 2.3 对齐 AntD `ConfigProvider` token（颜色、圆角、控件高度、阴影），验证现有 `app-theme` 测试通过
- [x] 2.4 新增 Token 一致性测试，断言主题常量与关键语义值，验证 `npm run test -- src/test/unit/renderer/ui-tokens.test.ts` 通过

## 3. 认证页与工作台外壳

- [x] 3.1 新增 `BrandMark` 并在欢迎、创建、打开、锁定页使用，验证四个页面组件测试通过
- [x] 3.2 统一认证卡片宽度、标题、间距、按钮层级与错误提示样式，验证 `npm run test -- src/test/unit/renderer/welcome-page.test.tsx src/test/unit/renderer/open-vault-page.test.tsx src/test/unit/renderer/locked-screen.test.tsx src/test/unit/renderer/create-vault-page.test.tsx` 通过
- [x] 3.3 调整工作台侧栏颜色、选中态、图标与底部操作样式，保留导航文案与行为，验证 `vault-shell` 测试通过
- [x] 3.4 为“关闭密码库”增加二次确认，并补充“确认后关闭、取消后保持会话”测试，验证 `vault-shell` 测试通过
- [x] 3.5 将窗口 `minWidth` 调整为 960，并把紧凑侧栏断点调整为 1080，验证 `npm run typecheck` 与窗口配置测试通过

## 4. 首页与凭据卡片

- [x] 4.1 在 `ui-store` 增加 `viewMode` 与 `setViewMode`，验证 `ui-store` 测试通过
- [x] 4.2 为 `CredentialCard` 增加 `layout` 变体并实现列表行布局，保留三区类名与操作逻辑，验证卡片相关测试通过
- [x] 4.3 首页增加网格/列表切换控件（图标按钮 + Tooltip），两种视图共享筛选结果，验证 `home-credentials` 与 `home-search` 测试通过
- [x] 4.4 统一首页头部、备份提醒、搜索筛选、区块标题、空态与无结果态样式，验证 `home-page` 测试通过
- [x] 4.5 将头像占位改为品牌浅底 + 深色首字，移除随机 HSL，验证卡片与详情测试通过
- [x] 4.6 统一卡片圆角、内边距、阴影、标签与底部元信息，验证同排高度与长文本场景测试通过

## 5. 凭据详情页

- [x] 5.1 重构详情头部操作区，保证最多一个主按钮，保留打开网站/快捷登录/编辑/删除入口与文案，验证 `credential-detail` 测试通过
- [x] 5.2 将凭据信息与账号项改为统一字段行布局，密码/PIN 使用等宽字体，保留默认明文、隐藏/显示与复制行为，验证 `credential-detail` 与 `credential-actions` 测试通过
- [x] 5.3 统一多账号项卡片、默认标记与备注样式，验证多账号场景测试通过

## 6. 编辑抽屉与分类标签管理

- [x] 6.1 将抽屉表单分为基础信息、组织与识别、类型字段、账号项、备注分区，验证 `credential-form` 测试通过
- [x] 6.2 增加字段级校验错误（名称、网址、标签数量），保留顶部全局错误，验证表单校验测试通过
- [x] 6.3 增加未保存修改提醒（快照比较 + 放弃/继续编辑确认），验证“有修改提示、无修改直接关闭”测试通过
- [x] 6.4 固定抽屉底部操作栏并统一按钮样式，验证表单保存/取消测试通过
- [x] 6.5 统一分类/标签弹窗的 Tab、列表行、行内重命名、删除确认与空态，并显示关联凭据数量，验证分类标签相关测试通过

## 7. 导入导出

- [x] 7.1 为导入面板增加格式说明、步骤条与阶段文案（解密、备份、保存），验证 `transfer-import` 测试通过
- [x] 7.2 优化导入冲突卡片、批量处理与结果统计样式，验证冲突与结果测试通过
- [x] 7.3 为导出面板增加格式说明、路径展示与成功摘要，验证 `transfer-export` 测试通过

## 8. 交互状态与可访问性

- [x] 8.1 统一按钮、输入、卡片、图标的悬停/按下/焦点/禁用样式，验证 `icon-button` 测试与手动键盘检查
- [x] 8.2 检查所有图标按钮 Tooltip 与危险操作确认覆盖，补充缺失项，验证对应测试
- [x] 8.3 校验关键前景/背景对比度并记录结果，验证对比度检查脚本或文档记录
- [x] 8.4 检查 960/1080/1280 三档窗口下无横向溢出与卡片裁切，验证 `npm run dev` 手动检查记录

## 9. 集成验证与交付文档

- [x] 9.1 运行 `npm run verify` 并修复全部失败项，记录真实结果
- [x] 9.2 运行 `npm run test:e2e` 验证核心流程无回归，记录真实结果
- [x] 9.3 运行 `npm run dev` 检查主要页面与弹窗，记录无法自动化的验证项
- [x] 9.4 输出 `docs/UI_IMPLEMENTATION_REPORT.md`（变更文件、实现说明、验证命令与结果）
- [x] 9.5 输出 `docs/UI_REGRESSION_TEST_REPORT.md`（回归范围、测试结果、未验证项与剩余风险）

## Workflow follow-up

- 用户确认后使用 `openspec-archive-change` 归档并更新主 specs。
