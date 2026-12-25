# Spec Delta

## ADDED Requirements

### Requirement: 写入消息
系统 SHALL 支持写消息 `SAVE_CREDENTIAL`，用于把浏览器提交的凭据保存进当前解锁的密码库。该消息 SHALL 与只读消息一样经过信封、协议版本、类型与限流校验；payload SHALL 由 schema 严格校验，缺少必填字段或含未知字段时返回固定参数错误。

#### Scenario: 保存成功
- **WHEN** 扩展发送合法的 `SAVE_CREDENTIAL` 且密码库已解锁
- **THEN** host 返回同一 `requestId` 的成功响应，密码库新增或合并该凭据

#### Scenario: 缺少必填字段
- **WHEN** `SAVE_CREDENTIAL` 的 payload 缺少名称、用户名或密码字段
- **THEN** host 返回固定参数错误，不执行任何写入

#### Scenario: 未知字段
- **WHEN** `SAVE_CREDENTIAL` 的 payload 含 schema 未声明的字段
- **THEN** host 返回固定参数错误，不执行任何写入

#### Scenario: 保存冲突
- **WHEN** 提交内容与既有凭据重复
- **THEN** host 返回固定的已存在错误码与文案，密码库内容不变

#### Scenario: 写入失败
- **WHEN** 写入过程中保存失败
- **THEN** host 返回固定的保存失败错误，密码库内容与写入前一致

### Requirement: 标签列表查询
系统 SHALL 支持只读消息 `GET_TAGS`，返回当前密码库的标签 id 与名称，供扩展的保存表单列出可复用的标签。该消息 SHALL 与只读消息一样经过信封、协议版本、类型与限流校验，并在会话未解锁时返回固定锁定错误。

#### Scenario: 返回标签列表
- **WHEN** 扩展发送 `GET_TAGS` 且密码库已解锁
- **THEN** host 返回标签 id 与名称列表

#### Scenario: 标签列表不含凭据内容
- **WHEN** 返回 `GET_TAGS` 结果
- **THEN** 结果中不出现任何凭据的用户名、密码、备注或网址

#### Scenario: 锁定拒绝查询标签
- **WHEN** 会话已锁定且扩展请求 `GET_TAGS`
- **THEN** host 返回固定锁定错误

#### Scenario: 标签查询 payload 含未知字段
- **WHEN** `GET_TAGS` 的 payload 含 schema 未声明的字段
- **THEN** host 返回固定参数错误

### Requirement: 写入委派与异步响应
`SAVE_CREDENTIAL` SHALL 由主实例委派给已打开的桌面端界面执行，界面保持密码库的唯一写入者；host 与桥接服务端 SHALL 支持异步处理，等待委派结果后再返回响应，SHALL NOT 由桥接链路直接写盘。

#### Scenario: 委派给界面执行
- **WHEN** 主实例收到 `SAVE_CREDENTIAL`
- **THEN** 主实例把保存请求转发给已打开的桌面端界面，由界面合并并保存

#### Scenario: 界面不可达
- **WHEN** 桌面端界面在限定时间内无法处理该次保存
- **THEN** host 返回固定超时错误，密码库内容不变

#### Scenario: 锁定后不残留明文
- **WHEN** 一次 `SAVE_CREDENTIAL` 完成后会话立即锁定
- **THEN** host 与主实例都不保留该次提交内容的明文副本

## MODIFIED Requirements

### Requirement: 消息校验
系统 SHALL 对每条消息做 schema 校验，并限制单条消息不超过 64 KiB、每秒不超过 30 条、单次响应不超过 5 秒。超限、超频或超时 SHALL 返回固定错误，SHALL NOT 返回部分数据或崩溃。写消息的响应超时覆盖「主实例委派界面并等待结果」的完整往返。

#### Scenario: 超大消息
- **WHEN** 单条消息超过 64 KiB
- **THEN** host 返回固定错误并丢弃该消息

#### Scenario: 速率超限
- **WHEN** 扩展在 1 秒内发送超过 30 条消息
- **THEN** host 对超出的消息返回固定限流错误

#### Scenario: 响应超时
- **WHEN** 主实例在 5 秒内没有响应
- **THEN** host 返回固定超时错误，不返回部分数据

#### Scenario: 缺少必填字段
- **WHEN** 消息缺少 `requestId`、`type` 或必填的 `payload` 字段
- **THEN** host 返回固定参数错误，不执行任何查询

#### Scenario: 写消息往返超时
- **WHEN** 界面在 5 秒内没有完成一次 `SAVE_CREDENTIAL`
- **THEN** host 返回固定超时错误，不返回部分数据

### Requirement: 锁定与门禁
系统 SHALL 在会话处于 `locked`、`welcome` 或 `boot` 时拒绝 `GET_MATCHES`、`GET_FILL_DATA` 与 `SAVE_CREDENTIAL`，返回固定锁定错误；锁定或关闭 SHALL 使 host 侧不保留任何明文缓存。

#### Scenario: 锁定拒绝取数
- **WHEN** 会话已锁定且扩展请求 `GET_MATCHES`
- **THEN** host 返回固定锁定错误，不返回任何凭据数据

#### Scenario: 未解锁拒绝取数
- **WHEN** 会话处于 `welcome` 或 `boot` 且扩展请求 `GET_FILL_DATA`
- **THEN** host 返回固定锁定错误

#### Scenario: 锁定拒绝写入
- **WHEN** 会话已锁定且扩展请求 `SAVE_CREDENTIAL`
- **THEN** host 返回固定锁定错误，不写入任何数据

#### Scenario: 锁定后不残留明文
- **WHEN** 会话在响应后立即锁定
- **THEN** host 不保留该响应的明文副本，后续请求重新向主实例取数