# Spec Delta

## MODIFIED Requirements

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