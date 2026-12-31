# Spec Delta

## MODIFIED Requirements

### Requirement: 消息协议与版本

系统 SHALL 使用 `protocolVersion = 2` 的消息信封 `{ protocolVersion, requestId, type, payload }`，响应 SHALL 为 `{ protocolVersion, requestId, ok, data | error }`。协议版本不匹配、未知消息类型或非法 JSON SHALL 返回固定错误，SHALL NOT 中断 host 进程。

#### Scenario: 正常往返
- **WHEN** 扩展发送合法消息
- **THEN** host 返回同一 `requestId` 的响应，`protocolVersion` 为 2

#### Scenario: 协议版本不匹配
- **WHEN** 消息的 `protocolVersion` 不是 2
- **THEN** host 返回固定版本错误，进程继续运行

#### Scenario: 旧版本扩展被拒
- **WHEN** 扩展仍使用 `protocolVersion = 1` 发送请求
- **THEN** host 拒绝该请求且不返回任何凭据数据

#### Scenario: 未知消息类型
- **WHEN** 消息的 `type` 不在支持列表中
- **THEN** host 返回固定错误，进程继续运行

#### Scenario: 非法 JSON
- **WHEN** stdin 收到的内容不是合法 JSON
- **THEN** host 返回固定解析错误，进程继续运行

### Requirement: 只读查询

系统 SHALL 支持 `PING`、`GET_VAULT_STATUS`、`GET_MATCHES`、`GET_FILL_DATA` 四类只读消息。`GET_MATCHES` 按当前站点返回匹配凭据摘要（凭据 id、名称、类型、默认账号项用户名、账号项数量与账号项摘要列表），SHALL NOT 返回密码、PIN、卡号、备注或密码历史。`GET_FILL_DATA` SHALL 在请求中携带发起页面的 `origin`，host SHALL 用站点匹配规则复核该 origin 与目标凭据网址，仅在匹配时返回用户名与密码。

#### Scenario: PING 返回状态
- **WHEN** 扩展发送 `PING`
- **THEN** host 返回协议版本、host 版本与主程序是否运行

#### Scenario: 查询会话状态
- **WHEN** 扩展发送 `GET_VAULT_STATUS`
- **THEN** host 返回会话状态与密码库名称，不返回文件路径

#### Scenario: 查询匹配凭据
- **WHEN** 扩展发送 `GET_MATCHES` 并带上当前站点来源
- **THEN** host 返回按站点匹配规则筛选后的凭据摘要列表

#### Scenario: 匹配摘要含账号项
- **WHEN** 某条凭据含多个账号项
- **THEN** 摘要中每个账号项包含账号项 id、名称与用户名，且不包含密码、PIN 或卡号

#### Scenario: 匹配摘要不含秘密
- **WHEN** 返回 `GET_MATCHES` 结果
- **THEN** 结果中不出现密码、PIN、卡号、备注全文或密码历史

#### Scenario: 账号项超过上限
- **WHEN** 某条凭据的账号项数量超过摘要上限
- **THEN** 摘要只包含上限数量的账号项，`itemCount` 仍反映真实总数

#### Scenario: 取用填充字段
- **WHEN** 用户选定一条凭据与账号项，并发送携带匹配 `origin` 的 `GET_FILL_DATA`
- **THEN** host 返回该账号项的用户名与密码

#### Scenario: 站点不匹配
- **WHEN** `GET_FILL_DATA` 携带的 `origin` 与目标凭据网址不精确匹配
- **THEN** host 返回固定非法消息错误，响应中不含用户名与密码

#### Scenario: 仿冒域名
- **WHEN** 凭据网址为 `https://example.com`，请求携带的 `origin` 为 `https://example.com.evil.test`
- **THEN** host 判定不匹配并拒绝，不返回凭据数据

#### Scenario: 缺少 origin
- **WHEN** `GET_FILL_DATA` 请求不含 `origin`
- **THEN** host 返回固定非法消息错误，不返回凭据数据

#### Scenario: 未知凭据 id
- **WHEN** `GET_FILL_DATA` 引用的凭据或账号项不存在
- **THEN** host 返回固定未找到错误，不返回其他凭据的数据
