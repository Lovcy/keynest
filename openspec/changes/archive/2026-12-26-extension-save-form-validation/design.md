# Design

## Context

见 `proposal.md`。扩展 popup 保存表单当前由 `extension/lib/popup-view.ts` 收集输入、`extension/lib/popup-controller.ts` 直接发送 `SAVE_CREDENTIAL`，扩展侧没有任何校验；主进程 `src/main/services/browser-bridge.ts` 用 `saveCredentialPayloadSchema` 校验失败后只返回通用错误码 `E_INVALID_MESSAGE`（文案「桥接消息格式不正确」）。扩展构建已配置 `@shared` 别名，popup 已引用 `@shared` 下的类型与常量。

## Goals / Non-Goals

**Goals:**

- 在 popup 内、发送请求之前发现全部字段问题，逐字段显示固定中文提示。
- 校验规则与主进程 schema 保持一致，避免出现扩展放行但主进程拒绝的输入。
- 校验失败时保留用户已填内容（含密码），不清空表单。

**Non-Goals:**

- 不修改主进程 schema、桥接协议或错误码。
- 不做输入时的实时校验，只在点击「保存到钥匣」提交时校验。
- 不改变标签输入的分隔与拆分规则（沿用 `splitTagNames`）。
- 不新增依赖。

## Decisions

1. **新增纯函数模块 `extension/lib/save-validation.ts`**，导出 `validateSaveForm(values): SaveFormErrors`（字段到固定中文文案的映射）与字段/提示文案常量。规则直接对应 `src/shared/schemas/bridge.ts` 的 `saveCredentialPayloadSchema`：
   - 名称：`trim()` 后非空且 ≤100；对应 schema 的 `trim().min(1).max(100)`。
   - 用户名：原始字符串非空且 ≤256（不 trim，与 schema 一致）。
   - 密码：允许为空，≤1024（不 trim）。
   - 网站链接：允许为空；`trim()` 后 ≤2048，且 `normalizeOptionalUrl` 不为 `null`。复用 `@shared/url` 的 `normalizeOptionalUrl`，不复制 URL 解析逻辑，避免规则漂移。
   - 标签：数量 ≤20，单个名称 ≤32（`splitTagNames` 已 trim 并丢弃空项，与主进程接收到的数组一致）。
   - 类型由固定下拉产生，无需校验。
   - 备选：直接调用 `saveCredentialPayloadSchema.safeParse`。放弃原因是 zod 错误不是中文固定文案、无法稳定映射到具体字段提示，且会把 zod 打包进 popup。

2. **校验放在控制器 `submitSave`**，而不是视图的 submit 事件里。视图保持「只收集与渲染」，控制器先调用 `validateSaveForm`；有错误时调用视图新增的 `showSaveErrors(errors)` 并直接返回，不调用 `client.request`。备选是在视图 submit 回调内拦截，但会让视图依赖校验规则，且测试不便区分「未发送请求」的职责。

3. **提示渲染为每个字段下方的独立元素**：`popup-view.ts` 在每个表单字段下预留 `<span data-testid="save-error-<field>" class="save-field-error" role="alert">`；`showSaveErrors` 先清空所有提示再写入本次错误，并为出错输入框设置 `aria-invalid="true"`。视图在 `reset()`/`showSaveForm()` 时清除这些引用，保证离开表单后不残留状态。提示只包含固定文案，不回显用户输入。

4. **修正后再次提交**：每次提交先由控制器重新收集表单值并校验；校验通过时调用 `showSaveErrors({})` 清除旧提示后发送请求。

## Risks / Trade-offs

- [扩展校验规则与主进程 schema 漂移] → 规则集中在 `save-validation.ts`，文案与边界用单元测试逐条覆盖；主进程 zod 校验保留为最终防线，即使漂移也不会写入非法数据。
- [提示占用 popup 空间导致布局跳动] → 提示样式使用小字号红色文本，仅在出错时出现；popup 宽度固定 320px 起，表单可纵向滚动。
- [密码/用户名等值被回显到错误信息] → 所有提示均为固定文案，不含用户输入。
