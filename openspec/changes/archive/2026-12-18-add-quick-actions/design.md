# Design

## Context

M4 已完成搜索、筛选、收藏与最近使用；`Credential.lastUsedAt` 已由详情页写入。现有代码已经预留 M5 的 IPC 契约：`clipboard:copy`、`clipboard:clear`、`shell:open-url` 通道、`CopyInput` / `CopyKind` / `ClipboardClearedEvent` 类型与 preload 白名单都已存在，但主进程未注册 handler，`src/main/services/clipboard.ts` 仍为空占位。`CredentialDetailPage` 目前只展示字段，`CredentialCard` 只有收藏与置顶按钮。

本增量不修改 `.vault` 容器、schemaVersion 或数据模型；剪贴板清除时长使用密码库既有的 `vault.settings.clipboardClearSeconds`（30/60/0），设置页仍留到 M7。

## Goals / Non-Goals

**Goals:**

- 在详情与首页卡片形成“复制字段 → 打开网站 → 快捷登录”的完整操作闭环。
- 剪贴板只清理本应用最近一次写入且未被替换的内容，并在锁定、关闭、退出时立即尝试清理。
- 复用 M4 的 `markCredentialUsed`，让复制与打开网站自然进入最近使用。
- 所有反馈文案固定、可测试，且不含任何秘密值。

**Non-Goals:**

- 不实现自动填充、浏览器扩展、自动登录或表单提交。
- 不清理系统剪贴板历史或第三方工具保存的副本。
- 不实现设置页修改清除时长、快捷键、系统托盘或指定浏览器。
- 不在首页或搜索结果中展示密码、PIN、完整卡号、持卡人或备注全文。
- 不新增依赖，不发起除 `shell.openExternal` 之外的网络行为。

## Decisions

### 1. 共享纯函数决定“能复制什么”和“能否快捷登录”

**决定：** 新增 `src/shared/credential-actions.ts`，从凭据与当前账号项计算：

- `getOpenableUrl(credential)`：调用 `normalizeOptionalUrl`，空值或非法值返回 `null`。
- `getCopyFields(credential, item)`：返回 `{ kind, value, label }[]`。
  - 非银行卡：非空用户名 → `username`（邮箱类型标签为“邮箱地址”，其他为“账号”）；非空密码 → `password`，标签“密码”。
  - 银行卡：卡号来自 `typeFields.cardNumber` → `card-number`，标签“卡号”；非空 PIN → `pin`，标签“PIN”。
- `canQuickLogin(credential, item)`：有有效网址、账号项存在且用户名非空。
- `getCopyFieldForCard(credential, item)`：与详情相同，但过滤掉 `card-number`，用于首页卡片。

空值不生成 action，因此 UI 自然不会出现复制空字符串的按钮；这比“复制按钮禁用”更符合“仅在字段有值时提供对应复制操作”。

**理由：** 字段映射、邮箱标签和卡片卡号限制集中在一处，主界面与卡片不会各写一遍；单元测试可直接覆盖。

**替代方案：** 在详情和卡片分别判断字段。放弃原因：两处规则容易漂移，且卡号“仅详情”边界难以保证。

### 2. 剪贴板服务由主进程持有，哈希比较用 Node crypto

**决定：** 实现 `ClipboardService`，依赖注入 `{ readText, writeText, hash, schedule, clearSchedule }`。Electron `clipboard` 适配器只在 `src/main/index.ts` 注入，服务本身可单测。

- `copy(value, kind, clearSeconds)`：写剪贴板，计算 `sha256(value)`，记录 `{ hash, kind, timer }`；取消旧计时器；`clearSeconds > 0` 时安排计时，返回 `clearAt` 时间戳，否则返回 `null`。
- 到期回调与 `clearIfOwned()`：读取当前文本，哈希等于记录的哈希才写入空字符串；读取或写入失败时返回 `{ cleared: false }`，不覆盖剪贴板。
- 新复制会替换上一条记录并取消旧计时。
- `dispose()` 取消计时并尝试清理。

`clearSeconds` 由主进程从当前会话 payload 读取，不由渲染进程传入，避免渲染进程自行把时长改成“从不”。

**理由：** 主进程是唯一允许操作系统剪贴板的层；哈希比较避免覆盖用户后来复制的内容；依赖注入让计时与失败分支可稳定测试。

**替代方案：** 渲染进程直接调用 `navigator.clipboard`。放弃原因：违反分层约束，无法保证锁定后清理，也无法与现有 IPC 契约一致。

### 3. 锁定、关闭与退出统一触发清理

**决定：** 在现有 `SESSION_EVENTS.locked` 订阅中，广播锁定事件和重载窗口之前先调用 `clipboard.clearIfOwned()`；`vault:close` handler 在 `session.close()` 后调用同一方法；`app.on('before-quit')` 调用 `clipboard.dispose()`。清理结果通过 `clipboard:cleared` 事件广播 `{ kind, cleared }`。

**理由：** 复用已有锁定事件链，避免在多个页面重复实现；关闭与退出不会经过 `locked` 事件，因此需要显式挂接。

**替代方案：** 只在渲染进程的锁定处理里清理。放弃原因：锁定会立即 reload，渲染进程不可靠；主进程必须在丢弃 DEK 前完成。

### 4. 清除事件扩展 `cleared` 字段

**决定：** 将 `ClipboardClearedEvent` 扩展为 `{ kind: CopyKind; cleared: boolean }`。`cleared=false` 表示读取或写入剪贴板失败；渲染进程显示“无法自动清除剪贴板，请手动清理”。事件类型同步到 preload 订阅与契约测试。

**理由：** 需求要求清除失败时明确提示风险；只发“已清除”会误导用户。

### 5. IPC handler 二次校验与错误映射

**决定：** 新增 `src/shared/schemas/actions.ts`：

- `clipboardCopyInputSchema`：`value` 为非空字符串、最大 8192 字符；`kind` 为四个枚举值。
- `openUrlInputSchema`：`url` 为非空字符串。

主进程 handler：

- `clipboard:copy`：先校验解锁状态（锁定 → `E_LOCKED`），再 zod 校验，再调用服务。
- `clipboard:clear`：调用 `clearIfOwned()`，返回 `void`。
- `shell:open-url`：校验解锁状态；用 `normalizeOptionalUrl` 再次规范化并拒绝空值/非法值（`E_INVALID_URL`）；调用 `shell.openExternal`；失败映射为新增的 `E_OPEN_URL_FAILED`（“无法打开网站，请检查系统默认浏览器”）。

新增错误码只用于打开浏览器失败，不包含 URL 或系统错误详情。

**理由：** 渲染进程校验只用于隐藏入口，主进程必须独立校验；URL 规范化函数已在共享层，避免两套规则。

**替代方案：** 打开失败复用 `E_INTERNAL`。放弃原因：文案无意义，用户无法区分应用异常与浏览器问题。

### 6. 渲染进程反馈使用 Ant Design 消息

**决定：** 在 `App.tsx` 外层增加 Ant Design `<App>` 上下文，组件通过 `App.useApp().message` 显示反馈；新增 `ClipboardNotifier` 订阅 `onClipboardCleared`，统一显示清除结果。

固定文案：

- 复制成功：`账号已复制，N 秒后自动清除`、`邮箱地址已复制…`、`密码已复制…`、`PIN 已复制…`、`卡号已复制…`；`N` 取当前密码库设置。
- `clearSeconds = 0`：`<字段>已复制；剪贴板不会自动清除，请手动清理`。
- 打开网站：`已在默认浏览器中打开网站`。
- 快捷登录：`已打开网站并复制账号，请手动粘贴登录`。
- 清除成功：`剪贴板内容已自动清除`；清除失败：`无法自动清除剪贴板，请手动清理`。
- 复制失败：`无法访问系统剪贴板`；打开失败：`无法打开网站，请检查系统默认浏览器`。

所有文案不拼接复制值。复制成功后调用 `markCredentialUsed`，复用既有防抖保存。

**理由：** 统一反馈组件避免每个页面维护自己的 toast；`markCredentialUsed` 已在 M4 验证，只更新 `lastUsedAt`。

### 7. 详情页操作

**决定：**

- 头部在 `getOpenableUrl` 非空时显示“打开网站”；在 `canQuickLogin` 为真时显示“快捷登录”。
- 凭据信息区：银行卡卡号非空时显示“复制卡号”。
- 账号项区：用户名非空时显示“复制账号/复制邮箱地址”；密码或 PIN 非空时在隐藏/显示按钮旁显示“复制密码/复制PIN”。
- 多项且无默认项时沿用现有账号项选择器；未选择前不显示快捷登录和字段复制按钮。
- 快捷登录先打开网站，打开成功后再复制用户名；打开失败不写剪贴板。打开成功但复制失败时提示已打开网站并提示无法复制。

**理由：** 详情页已有账号项选择状态，直接复用；先打开再复制可避免网站打不开却已把用户名放进剪贴板。

### 8. 首页卡片操作

**决定：**

- 卡片保留“点击进入详情”；新增操作区：
  - 有有效网址时显示“打开网站”图标按钮。
  - 新增“更多”下拉菜单，菜单项来自 `getCopyFieldForCard`，另有“快捷登录”（`canQuickLogin` 为真时）。
  - 所有按钮与菜单项调用 `stopPropagation`，不触发卡片跳转。
- 卡片不提供“复制卡号”；银行卡只提供“复制PIN”。
- `resolveSelectedItem` 能解析出默认项或唯一项时直接执行；多个账号项且无默认项时，打开共享账号项选择弹窗，选中后执行原操作，不修改默认项。
- 无账号项时只保留“打开网站”，不显示复制与快捷登录。

**理由：** 满足“详情 + 首页卡片”的操作入口，同时遵守卡号只在详情复制的需求边界；共享规则函数避免卡片与详情差异。

### 9. 最近使用更新位置

**决定：** 渲染进程在复制、打开网站、快捷登录成功后调用 `useVaultStore.markCredentialUsed(credentialId)`。快捷登录以“打开网站成功”为成功条件；复制失败或打开失败不调用。主进程不直接写 `lastUsedAt`，避免与 payload 保存链路重复。

**理由：** `markCredentialUsed` 已通过 M4 测试，负责 revision 递增和防抖保存；主进程不持有渲染进程的完整 payload 编辑状态。

## Risks / Trade-offs

- [复制后用户立即锁定，计时器尚未触发] → 锁定流程显式调用 `clearIfOwned`，并取消计时器。
- [清除失败但用户未看到提示] → 通过 `clipboard:cleared { cleared: false }` 事件显示固定风险文案；M5 不依赖尚未实现的日志服务。
- [渲染进程设置与主进程会话设置短暂不一致] → M5 设置页未开放修改；主进程读取当前会话 payload 的设置，后续 M7 保存后再同步。
- [多项无默认项时卡片操作增加一次选择] → 与 8.9 既有语义一致；选择不改变默认项，避免隐式写入。
- [快捷登录被误解为自动登录] → 文案固定为“已打开网站并复制账号，请手动粘贴登录”；禁止出现“已登录”。
- [卡片菜单误触跳转] → 所有快捷操作阻止事件冒泡，并增加组件测试。
- [复制卡号违反详情限制] → 共享函数在卡片场景过滤 `card-number`，并有专门测试。

## Migration Plan

无数据迁移。`lastUsedAt`、`clipboardClearSeconds` 与所有字段已存在；回滚后仅失去复制和打开网站入口，已写入的 `lastUsedAt` 仍是合法字段。

## Open Questions

无。操作入口、快捷登录语义与卡号限制已确认；其余为实现细节。
