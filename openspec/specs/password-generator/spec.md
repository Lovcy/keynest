# password-generator Specification

## Purpose

定义本地密码生成的字符集、长度与选项约束、随机源要求、结果处理，以及在凭据表单中的使用边界，让用户能就地生成高强度密码，同时保证生成过程不写库、不落日志、不降低既有安全边界。

## Requirements

### Requirement: 生成选项与字符集
系统 SHALL 提供长度（8–128，默认 20）、小写字母、大写字母、数字、符号与「排除易混淆字符」选项。字符集 SHALL 固定为：小写 `abcdefghijklmnopqrstuvwxyz`、大写 `ABCDEFGHIJKLMNOPQRSTUVWXYZ`、数字 `0123456789`、符号 `!@#$%^&*()-_=+[]{};:,.?`（不含引号、反斜杠、反引号、斜杠、尖括号、空格与管道符）。至少一个字符集 SHALL 保持选中。

#### Scenario: 默认选项生成
- **WHEN** 用户首次打开生成器面板
- **THEN** 长度默认为 20，四个字符集默认全部选中，排除易混淆字符默认关闭

#### Scenario: 长度超出范围
- **WHEN** 请求的长度小于 8 或大于 128
- **THEN** 系统返回 `E_INVALID_INPUT`，不生成结果

#### Scenario: 取消全部字符集
- **WHEN** 用户取消全部字符集选项
- **THEN** 系统返回 `E_INVALID_INPUT`，不生成结果

### Requirement: 随机源与均匀性
系统 SHALL 使用操作系统 CSPRNG（Node 官方 `crypto.randomInt`）产生随机数，SHALL NOT 使用 `Math.random` 或任何非密码学随机源。字符选取 SHALL 无模偏，SHALL NOT 使用取模截断。随机数实现 SHALL 只存在于主进程，渲染进程 SHALL NOT 自行实现随机逻辑。

#### Scenario: 主进程提供随机源
- **WHEN** 渲染进程请求生成密码
- **THEN** 主进程使用 `crypto.randomInt` 产生随机数并返回结果，渲染进程不持有随机数实现

#### Scenario: 非密码学随机源被拒绝
- **WHEN** 代码审查或测试扫描发现 `Math.random` 用于密码生成
- **THEN** 该实现 SHALL 被视为不符合本需求

### Requirement: 生成结果约束
生成结果的长度 SHALL 等于所选长度。当某字符集被选中时，结果 SHALL 至少包含该字符集中的一个字符，且字符顺序 SHALL 随机打乱。排除易混淆字符后变为空的字符集 SHALL 被忽略；若所有字符集均为空，SHALL 返回 `E_INVALID_INPUT`。

#### Scenario: 选中字符集均有代表
- **WHEN** 同时选中四个字符集并生成
- **THEN** 结果同时包含小写、大写、数字与符号各至少一个，长度等于所选长度

#### Scenario: 排除易混淆字符
- **WHEN** 开启「排除易混淆字符」并生成
- **THEN** 结果不包含 `O`、`0`、`o`、`I`、`l`、`1`

#### Scenario: 排除后字符集为空
- **WHEN** 某字符集在排除易混淆字符后没有剩余字符
- **THEN** 该字符集被忽略，其余字符集正常参与生成

### Requirement: 生成器使用边界
生成器 SHALL NOT 写入密码库、SHALL NOT 自动保存、SHALL NOT 修改任何凭据数据。生成结果 SHALL NOT 写入日志、错误信息或遥测。生成器 SHALL 仅在解锁状态下可用；面板关闭或会话锁定时 SHALL 清空内存中的生成结果。

#### Scenario: 生成不写库
- **WHEN** 用户生成密码但未点击「填入」或未保存表单
- **THEN** 密码库文件与当前会话数据均不发生变化

#### Scenario: 生成结果不进日志
- **WHEN** 用户多次生成密码
- **THEN** 应用日志中不出现生成结果、字符集内容或选项明细

#### Scenario: 锁定后不可生成
- **WHEN** 密码库处于锁定或未解锁状态时请求生成
- **THEN** 系统返回 `E_LOCKED`，不产生结果

### Requirement: 表单入口与填入
凭据表单的密码/PIN 输入框 SHALL 提供「生成」入口。点击「填入」时，生成结果写入当前账号项的密码输入框（未保存状态）；若该输入框已有非空内容，SHALL 先请求确认覆盖，取消则不改数据。生成器 SHALL NOT 自动保存或提交表单。

#### Scenario: 填入空密码框
- **WHEN** 当前账号项密码框为空且用户点击「填入」
- **THEN** 生成结果写入该输入框，表单处于未保存状态

#### Scenario: 覆盖已有密码需确认
- **WHEN** 当前账号项密码框已有非空内容且用户点击「填入」
- **THEN** 系统先请求确认覆盖；用户取消时输入框内容不变

#### Scenario: 银行卡 PIN 也可生成
- **WHEN** 凭据类型为银行卡且用户点击 PIN 输入框的「生成」
- **THEN** 生成结果可填入 PIN 输入框，长度仍受生成器选项约束

### Requirement: 生成结果复制
生成器面板 SHALL 提供复制操作，复用既有剪贴板复制链路（含按 `clipboardClearSeconds` 自动清除与锁定清理）。复制反馈 SHALL NOT 包含生成结果原文。

#### Scenario: 复制生成结果
- **WHEN** 用户在生成器面板点击复制
- **THEN** 生成结果写入剪贴板，反馈文案不包含结果原文，并按当前剪贴板清除时间自动清除

#### Scenario: 空结果不可复制
- **WHEN** 生成器面板尚未产生结果
- **THEN** 复制操作不可用