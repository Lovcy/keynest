# browser-bridge Specification

## Purpose

定义桌面端 Native Messaging host 的进程模型、消息协议、来源白名单、消息校验与只读查询行为，让浏览器扩展能在用户主动触发时查询匹配凭据并取用填充字段，同时保证锁定拒绝、秘密不落日志、host 故障不影响桌面密码管理核心功能。

## Requirements

### Requirement: host 进程与生命周期
系统 SHALL 提供可被浏览器启动的 Native Messaging host 可执行文件，通过 stdin/stdout 以 4 字节**小端**长度前缀加 UTF-8 JSON 收发消息（长度字段按 Chrome 的本地字节序解析，Windows 为小端）。host 启动时 SHALL 连接运行中主实例的本地命名管道；主实例未运行或管道不可用时 SHALL 返回固定错误并退出，SHALL NOT 自动启动主程序，SHALL NOT 监听 TCP 端口。

#### Scenario: 浏览器启动 host
- **WHEN** 扩展通过 Native Messaging 连接 host
- **THEN** host 启动、连接命名管道，并对 `PING` 返回协议版本与主程序状态

#### Scenario: 主程序未运行
- **WHEN** host 启动时主实例未运行
- **THEN** host 返回固定错误并退出，不自动启动主程序

#### Scenario: 管道断开
- **WHEN** 主实例在会话中退出或命名管道断开
- **THEN** host 返回固定错误并退出，不返回部分数据

#### Scenario: 不监听网络
- **WHEN** host 正在运行
- **THEN** 进程不创建 TCP 监听端口，也不发起任何网络请求

#### Scenario: 帧长度按小端解析
- **WHEN** 浏览器或主实例按 4 字节小端长度前缀发送帧
- **THEN** host 正确解出该帧；按大端长度前缀写入的帧被判定为长度非法

#### Scenario: stdout 对齐
- **WHEN** host 在 Windows 上启动
- **THEN** host 先补发一条固定长度的空消息，抵消 Electron 启动时写入 stdout 的字节，使后续帧按长度前缀对齐

### Requirement: 消息协议与版本
系统 SHALL 使用 `protocolVersion = 1` 的消息信封 `{ protocolVersion, requestId, type, payload }`，响应 SHALL 为 `{ protocolVersion, requestId, ok, data | error }`。协议版本不匹配、未知消息类型或非法 JSON SHALL 返回固定错误，SHALL NOT 中断 host 进程。

#### Scenario: 正常往返
- **WHEN** 扩展发送合法消息
- **THEN** host 返回同一 `requestId` 的响应，`protocolVersion` 为 1

#### Scenario: 协议版本不匹配
- **WHEN** 消息的 `protocolVersion` 不是 1
- **THEN** host 返回固定版本错误，进程继续运行

#### Scenario: 未知消息类型
- **WHEN** 消息的 `type` 不在支持列表中
- **THEN** host 返回固定错误，进程继续运行

#### Scenario: 非法 JSON
- **WHEN** stdin 收到的内容不是合法 JSON
- **THEN** host 返回固定解析错误，进程继续运行

### Requirement: 来源白名单
系统 SHALL 只在 manifest 的 `allowed_origins` 中列出 `chrome-extension://<扩展 ID>/*`（`BRIDGE_ALLOWED_ORIGINS` 的取值；Chrome 把该字段当 match pattern 解析，必须带路径段，裸扩展 ID 会被判为 "Empty path"），不使用通配符或 `*`；未列入的扩展 SHALL 无法建立连接。host SHALL NOT 把消息中自带的来源声明当作授权依据。

#### Scenario: 白名单内扩展可连接
- **WHEN** 已注册扩展 ID 的扩展连接 host
- **THEN** host 接受连接并处理消息

#### Scenario: 白名单外扩展被拒绝
- **WHEN** 未注册的扩展尝试连接
- **THEN** 浏览器拒绝建立连接，host 不收到任何消息

#### Scenario: 通配符不被接受
- **WHEN** 安装或升级时校验 manifest
- **THEN** `allowed_origins` 含 `*` 或非扩展 ID 条目时判定为非法并拒绝安装

#### Scenario: 缺少路径段的裸扩展 ID 不被接受
- **WHEN** 安装或升级时校验 manifest
- **THEN** `allowed_origins` 中的条目缺少路径段时判定为非法并拒绝安装

#### Scenario: 消息内的来源声明不被信任
- **WHEN** 消息体包含声称来自其他扩展的来源字段
- **THEN** host 忽略该字段，只按 manifest 白名单判定

#### Scenario: 扩展 ID 固定
- **WHEN** 扩展以 manifest 中的 `key` 字段加载
- **THEN** 扩展 ID 与 `BRIDGE_ALLOWED_ORIGINS` 中的条目一致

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

### Requirement: 只读查询
系统 SHALL 支持 `PING`、`GET_VAULT_STATUS`、`GET_MATCHES`、`GET_FILL_DATA` 四类只读消息。`GET_MATCHES` 按当前站点返回匹配凭据摘要（凭据 id、名称、类型、默认账号项用户名、账号项数量），SHALL NOT 返回密码、PIN、卡号、备注或密码历史。`GET_FILL_DATA` 按用户选定的凭据与账号项返回最小填充字段（用户名与密码）。

#### Scenario: PING 返回状态
- **WHEN** 扩展发送 `PING`
- **THEN** host 返回协议版本、host 版本与主程序是否运行

#### Scenario: 查询会话状态
- **WHEN** 扩展发送 `GET_VAULT_STATUS`
- **THEN** host 返回会话状态与密码库名称，不返回文件路径

#### Scenario: 查询匹配凭据
- **WHEN** 扩展发送 `GET_MATCHES` 并带上当前站点来源
- **THEN** host 返回按站点匹配规则筛选后的凭据摘要列表

#### Scenario: 匹配摘要不含秘密
- **WHEN** 返回 `GET_MATCHES` 结果
- **THEN** 结果中不出现密码、PIN、卡号、备注全文或密码历史

#### Scenario: 取用填充字段
- **WHEN** 用户选定一条凭据与账号项并发送 `GET_FILL_DATA`
- **THEN** host 返回该账号项的用户名与密码

#### Scenario: 未知凭据 id
- **WHEN** `GET_FILL_DATA` 引用的凭据或账号项不存在
- **THEN** host 返回固定未找到错误，不返回其他凭据的数据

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

### Requirement: manifest 注册与卸载
系统 SHALL 提供 Windows 下的 manifest 注册与卸载：注册时写入 Chrome 与 Edge 的 `NativeMessagingHosts` 注册表项并指向随应用安装的 manifest；卸载时 SHALL 只删除注册信息，不删除 vault、设置或备份。

#### Scenario: 安装时注册
- **WHEN** 用户完成安装
- **THEN** Chrome 与 Edge 的 `NativeMessagingHosts` 下存在指向已安装 manifest 的注册表项

#### Scenario: 升级时校验 manifest 路径
- **WHEN** 应用升级
- **THEN** 注册表指向的 manifest 路径仍存在且内容有效

#### Scenario: 卸载时保留数据
- **WHEN** 用户卸载应用
- **THEN** 注册表项被删除，vault、设置与备份文件保持不变

### Requirement: 桥接安全边界
桥接链路 SHALL 完全在本机运行，SHALL NOT 发起网络请求或上传数据。host 与主实例 SHALL NOT 把主密码、密码、PIN、卡号、备注或 payload 写入日志、错误信息或崩溃报告。

#### Scenario: 不发起网络请求
- **WHEN** 用户通过扩展查询或取用凭据
- **THEN** 系统只在 host 与主实例之间通过本地命名管道通信，不产生网络请求

#### Scenario: 日志不含秘密
- **WHEN** 桥接链路处理消息
- **THEN** 日志只记录事件类型、错误码与耗时，不出现凭据字段

#### Scenario: 错误不回显秘密
- **WHEN** 消息校验或查询失败
- **THEN** 返回的错误只包含固定错误码与固定文案，不回显消息内容