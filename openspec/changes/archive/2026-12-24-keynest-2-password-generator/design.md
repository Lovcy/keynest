# Design

## Context

现有密码库是 Electron + React + TypeScript，主进程持有全部密码学与文件能力，渲染进程只通过 `window.workbench` 白名单调用 IPC（见 `docs/ARCHITECTURE.md`）。`src/shared/` 只允许纯类型、常量与纯函数，不得引入 Node。凭据表单 `CredentialFormDrawer.tsx` 的密码输入框已有一个「显示/隐藏」按钮，位于 `Space.Compact` 中。

本变更不改变 payload schema，也不触碰 KDF/AEAD/密钥层级/AAD/nonce/容器格式；阶段 1 已交付的迁移框架与写入锁在本变更中不被修改。

## Goals / Non-Goals

**Goals:**

- 生成逻辑作为 `src/shared/` 纯函数实现，随机源注入，可离线单测覆盖全部字符集分支。
- 随机数只由主进程 Node 官方 `crypto.randomInt` 产生，渲染进程不持有随机实现。
- 生成器与既有剪贴板、锁定清理链路复用，不新增平行实现。
- 新增 IPC 通道按仓库约定同步 5 处：通道常量、IPC 类型、preload、主进程 handler、契约测试。

**Non-Goals:**

- 不新增独立「生成器」页面或路由；入口只在凭据表单内。
- 不持久化生成器选项（长度、字符集开关）到 `settings.json`；选项为会话内状态，应用重启后回到默认值。
- 不做密码强度评分（属阶段 2 的「安全检测」变更）。
- 不生成 PIN 专用短数字串规则；银行卡 PIN 复用同一生成器与选项。
- 不引入任何第三方随机数或密码学依赖。

## Decisions

### D1. 生成器放在 `src/shared/`，随机源以参数注入

`generatePassword(options, randomInt)` 是纯函数：`randomInt(min, max)` 返回 `[min, max)` 内的整数。主进程传入 `(min, max) => randomInt(min, max)`（Node `crypto`），测试传入确定性序列。

- 理由：`src/shared/` 不能引入 Node，但生成规则（字符集、长度、排除、至少一个代表、打乱）是本次唯一有实质复杂度的部分，必须可单测；把随机源做成参数既满足分层约束，又让测试能断言确定性输出。
- 备选：把整个生成器放进主进程服务。放弃，因为规则无法在 `src/shared/` 单测，且与既有「纯函数放 shared」的约定不一致。
- 备选：渲染进程用 Web Crypto `crypto.getRandomValues` 自行采样。放弃，因为要在渲染进程重复实现无偏采样，且与「主进程持有全部密码学能力」的既有边界冲突。

### D2. 新增 IPC 通道 `password:generate`，而不是复用 `vault:*`

- 通道名 `password:generate`，入参为生成选项，返回生成结果字符串。
- 理由：生成与密码库读写无关，不应挂到 `vault:` 域下；`password:` 域与既有 `clipboard:`、`shell:` 同级，语义清晰。
- 该通道要求会话处于解锁态（与表单可达性一致），锁定态返回 `E_LOCKED`。

### D3. 无偏采样用拒绝采样，不用取模

`randomInt(0, charset.length)` 由 Node 直接提供无偏整数；若需自行实现（测试替身），使用拒绝采样：取 `randomInt(0, 2^32)`，落在 `floor(2^32 / n) * n` 之外的值重取。

- 理由：取模会引入可计算的偏差，对密码生成不可接受。
- 备选：`Math.floor(random() * n)`。放弃，`Math.random` 非 CSPRNG。

### D4. 字符集与「至少一个代表」在纯函数内保证

- 字符集固定为常量，不在运行期从配置读取，避免恶意或错误配置扩大字符集。
- 先按选中字符集各取一个字符，再从合并字符池补齐剩余长度，最后用 Fisher–Yates 打乱。
- 排除易混淆字符在构建字符池时过滤；过滤后为空的字符集被忽略，全部为空则 `E_INVALID_INPUT`。
- 理由：先各取一个再打乱，才能同时满足「长度精确」与「每个选中字符集至少一个代表」，且不需要重试循环。

### D5. 生成器面板是受控组件，结果只存在于组件内存

- `PasswordGeneratorPanel` 持有 `value`、选项与「已生成」状态；关闭面板或收到 `vault:locked` 时清空。
- 「填入」通过回调把值交给 `CredentialFormDrawer` 的 `updateItem`，只改表单草稿，不触发保存。
- 覆盖非空密码框前用 Ant Design `Modal.confirm` 二次确认。
- 理由：与既有「表单草稿 + 防抖保存」模型一致，不引入新的状态通道。

### D6. 复制走既有 `clipboard:copy`

生成器面板的复制按钮调用既有 `clipboard.copy`，因此自动清除、锁定清理、`clipboard:cleared` 广播与反馈文案全部复用，不新增剪贴板逻辑。

## Risks / Trade-offs

- **生成结果可能残留在 React 组件内存** → 面板关闭与锁定时显式清空；不写入任何持久化存储；依赖既有锁定清理链路。
- **选项不持久化，重启后回到默认** → 已记录为 Non-Goal；若用户反馈强烈，可在后续变更中把选项并入 `settings.json`（非敏感字段）。
- **符号集可能被少数网站拒绝** → 符号集已排除引号、反斜杠、反引号、斜杠、尖括号、空格与管道符；用户可通过取消「符号」选项规避。
- **新增 IPC 通道带来契约维护成本** → 按仓库约定同步 5 处并补契约测试，`npm run verify` 覆盖。
- **「至少一个代表」在极短长度下可能挤压随机性** → 长度下限为 8，选中字符集最多 4 个，剩余 4 位仍随机；影响可忽略。

## Migration Plan

无数据迁移。本变更不改变 payload schema、容器格式与设置文件结构；已有 `.vault` 文件无需迁移，回滚只需还原代码与 IPC 契约。

## Open Questions

无。生成器选项持久化已明确列为 Non-Goal，若后续需要属于独立变更。