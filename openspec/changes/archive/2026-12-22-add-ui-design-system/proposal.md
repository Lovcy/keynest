# Proposal

## Why

当前界面功能完整，但视觉与交互缺少统一口径：品牌色存在三套取值（AntD token、CSS 主按钮、黄铜变量），字号/圆角/间距没有阶梯，搜索命中标签与头像使用冷色/随机色相，响应式断点在打包应用中不可达，表单错误与异步反馈也不一致。需要一次系统性收敛，建立可复用的设计系统，避免后续页面继续各自漂移。

## What Changes

- 建立 Warm Minimalism 设计 Token：页面/卡片背景、品牌色与悬停色、选中背景、主要/辅助文字、分割线、语义色、字体、字号、字重、间距、圆角、阴影、动效。
- 把 CSS 变量与 AntD `ConfigProvider` token 对齐到同一组值，移除硬编码颜色字面量。
- 统一认证页、工作台外壳、首页、凭据详情、编辑抽屉、分类标签管理、导入导出的视觉与交互。
- 首页新增网格/列表视图切换（纯前端展示，不改变数据、排序或筛选规则）。
- 编辑抽屉新增未保存修改提醒与字段级校验；关闭密码库新增二次确认。
- 图标按钮统一提供 Tooltip；危险操作统一确认；异步操作统一 loading 与成功/失败反馈。
- 统一焦点环、对比度、键盘可达性与窗口缩放下的网格降列行为。
- SHALL NOT 修改密码库数据结构、加解密逻辑、IPC 契约、现有业务字段或功能结果。

## Capabilities

### New Capabilities

- `ui-design-system`: 统一设计 Token、组件视觉与交互状态、页面布局规范、可访问性与响应式约束。

### Modified Capabilities

- 无。现有 `credential-management`、`credential-search`、`vault-session`、`vault-transfer` 等业务规格保持不变；本次只新增视觉与交互规范。

## Impact

- 渲染层：`src/renderer/src/styles/global.css`、`App.tsx`、新增 `src/renderer/src/theme/tokens.ts`。
- 页面与组件：`routes/*`、`components/layout/*`、`components/credentials/*`、`components/transfer/*`、`components/ui/*`。
- UI 状态：`stores/ui-store.ts` 新增视图模式（内存态，不持久化）。
- 测试：更新受 DOM 结构影响的组件测试与 E2E 选择器，新增未保存提醒、视图切换、关闭确认、Token 一致性测试。
- 不涉及 `src/main/`、`src/preload/`、`src/shared/`、数据 schema、加密、IPC 或依赖变更。
