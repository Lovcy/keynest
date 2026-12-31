# Tasks

## 1. 浮层组件改造

- [x] 1.1 从 `extension/lib/inline-prompt.ts` 的 `PromptState` 删除 `entry`，从 `PromptController` 删除 `showEntry` 及 `renderPromptContent` 中的入口分支，运行 `npm run test -- src/test/unit/extension/inline-prompt.test.ts` 并更新已有入口用例后通过
- [x] 1.2 把 `resolveAnchorRect` 改为纯函数，入参为字段矩形、浮层尺寸、视口尺寸，返回 `{ left, top, width }`，实现下方等宽、下方不足翻到上方、右侧越界收拢三条规则，新增单元测试覆盖三种边界
- [x] 1.3 控制器先渲染再测量浮层高度并定位，`anchorTo`、滚动与窗口缩放时按缓存的浮层尺寸重新定位，新增测试断言定位随视口与锚点变化
- [x] 1.4 「点击浮层外部关闭」增加例外：命中锚点字段本身时不关闭，避免与字段的唤出逻辑互相打断，新增测试覆盖

## 2. 触发逻辑改造

- [x] 2.1 在 `extension/lib/content-script.ts` 用 `findFillTargets(doc)` 判定「可填充字段」，聚焦目标为账号框或密码框时都发起匹配查询，新增单测覆盖账号框触发、密码框触发、无关输入框不触发
- [x] 2.2 删除「钥匣 · N」入口：查询命中后直接 `showList`，移除 `INLINE_LOCKED_NOTICE` 与 `showEntry` 调用，`E_LOCKED` 与无匹配、桥接失败一样静默，更新 `inline-fill-trigger.test.ts` 后通过
- [x] 2.3 捕获阶段监听 `focusin` 与 `pointerdown`：列表已展示时不重复查询，列表收起后再次点击同一字段可重新唤出，新增对应单测
- [x] 2.4 确认点选后仍走既有 `applyFill` 且不提交表单，补充断言「不派发 submit、不点击按钮」的测试

## 3. 品牌头部与视觉样式

- [x] 3.1 在 `extension/lib/inline-prompt.ts` 的 `STYLE` 中把配色、圆角、分隔线、悬停底色与阴影对齐 `src/renderer/src/theme/tokens.ts` 的浅色 Token，主文字 `#342F28`、次文字 `#6B665E`、面板描边 `#E7E3DC`、悬停 `#FBF8F2`、圆角 10px，核对样式字符串内无旧的中性灰值残留
- [x] 3.2 面板顶部加 2px 主题色 `#B98743` 强调线，头部使用 `#FDFBF7` 底纹与 `#F0ECE4` 分隔线，主题色除这条线与图标外不用于其他元素
- [x] 3.3 用 `?inline` 引入 `extension/public/icons/icon-48.png` 作为 data URI，在头部以 20px 圆角图标渲染，确认构建产物 `dist-extension/content.js` 中不含外部资源引用，且运行 `npm run build:extension` 后产物体积增量在 7KB 以内
- [x] 3.4 头部显示应用名「钥匣 · KeyNest」与右侧账号数量（如「2 个账号」），数量取自候选行数，新增渲染测试覆盖单条与多条时头部文案

## 4. 安全断言

- [x] 4.1 在 `src/test/unit/extension/extension-safety.test.ts` 增加断言：候选列表渲染结果与 shadow DOM 文本中不含密码，且密码只在点选后经桥接取用

## 5. 文档同步

- [x] 5.1 更新 `docs/features/smart-autofill/REQUIREMENTS.md` 与 `TECHNICAL_DESIGN.md` 中「聚焦密码框 → 入口 → 展开」的交互描述为新交互（聚焦账号/密码框即出列表、下方等宽定位、无匹配静默），核对无残留旧文案

## 6. 收口

- [x] 6.1 运行 `npm run verify` 全部通过（typecheck + lint + 格式检查 + test + openspec validate）
- [x] 6.2 运行 `npm run test:e2e:extension`：真实 Chrome + 打包桌面端下确认点击账号框与密码框都直接出现候选列表、点选能填入且不提交表单（4/4 通过）

## 7. 定位改为侧边翻转

- [x] 7.1 `resolvePanelWidth` 改为紧凑固定宽度 280px（视口过窄时收窄），不再跟随字段宽度；更新 `resolvePanelWidth` 与 `resolveAnchorRect` 单测后通过
- [x] 7.2 `resolveAnchorRect` 按「右侧 → 左侧 → 上方 → 下方」选择落位，侧边与字段顶部对齐并按视口上下边界平移，新增四种落位与边界夹紧的单测后通过
- [x] 7.3 控制器按固定宽度定宽再测高定位，滚动/缩放重算；更新定位用例后 `npm run verify` 通过，并运行 `npm run test:e2e:extension` 确认登录页点击账号框时列表出现在字段侧面

