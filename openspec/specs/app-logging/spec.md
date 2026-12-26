# app-logging Specification

## Purpose

定义主进程日志的结构化字段、敏感信息过滤、落盘位置与轮转上限，使排障信息可长期保留，同时保证密码、凭据内容、完整路径与 payload 片段不会进入日志。

## Requirements

### Requirement: 结构化日志字段

系统 SHALL 只通过结构化事件对象记录日志，允许字段限定为时间、级别、事件名、错误码、操作结果、数量统计、应用版本、平台与脱敏后的堆栈。系统 SHALL NOT 接受自由文本、凭据内容或 payload 片段作为日志正文。

#### Scenario: 记录启动事件
- **WHEN** 应用完成启动
- **THEN** 日志包含版本、平台与固定启动事件名，不包含密码库名称、用户名或文件路径

#### Scenario: 记录保存失败
- **WHEN** 密码库保存失败
- **THEN** 日志只包含固定事件名、错误码与时间，不包含 payload、凭据字段或完整文件路径

### Requirement: 敏感字段过滤

系统 SHALL 在写入日志前丢弃键名匹配 `/password|secret|token|credential|master/i` 的字段，并拒绝写入密码、PIN、卡号、持卡人、主密码、导出密码、用户名、备注、完整 URL 或图片内容。错误信息 SHALL 使用固定业务文案或脱敏后的堆栈，SHALL NOT 回传原始异常值。

#### Scenario: 敏感键被丢弃
- **WHEN** 调用方提交包含 `password`、`token` 或 `masterPassword` 键的事件
- **THEN** 这些键与其值不写入日志，其余允许字段正常记录

#### Scenario: 异常对象脱敏
- **WHEN** 记录一个包含请求参数或敏感消息的异常
- **THEN** 日志只保留异常类型、错误码与脱敏堆栈，不包含原始消息中的敏感值

### Requirement: 日志落盘与轮转

系统 SHALL 把日志写入应用数据目录下的 `logs/app.log`（免安装模式跟随可执行文件旁 `data/logs/app.log`）；单个文件达到 2 MB 时 SHALL 轮转，最多保留 3 份历史日志，超出部分自动删除。日志目录 SHALL 与应用设置、密码库文件分离。

#### Scenario: 达到轮转上限
- **WHEN** `app.log` 达到 2 MB
- **THEN** 系统将其轮转为历史文件并创建新日志，历史文件总数不超过 3 份

#### Scenario: 日志目录位置
- **WHEN** 应用写入日志
- **THEN** 安装版写入用户数据目录，免安装版写入可执行文件旁 `data/logs/`，不写入 `Program Files`

### Requirement: 日志失败不影响业务

日志初始化或写入失败 SHALL NOT 阻止应用启动、解锁、保存、导入导出、锁定或退出；系统 SHALL 在无法写入日志时静默降级，且 SHALL NOT 把日志错误暴露为包含敏感信息的界面提示。

#### Scenario: 日志目录不可写
- **WHEN** 日志目录创建或写入失败
- **THEN** 应用继续执行原操作，界面不出现日志内容或路径

#### Scenario: 轮转失败
- **WHEN** 历史日志重命名或删除失败
- **THEN** 当前操作不受影响，后续写入继续尝试
