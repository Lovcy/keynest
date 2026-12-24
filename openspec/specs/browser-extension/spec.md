# browser-extension Specification

## Purpose

定义 Chrome/Edge 扩展的清单、权限、popup 交互、后台原生消息客户端与错误状态，让用户在登录页点击扩展后能查询匹配凭据并填充，同时保证不自动填充、不持久化明文、权限最小化。

## Requirements

### Requirement: 扩展清单与权限
系统 SHALL 提供 Manifest V3 扩展，`permissions` 只包含 `nativeMessaging` 与 `scripting`，`host_permissions` 只包含 `http://*/*` 与 `https://*/*`；SHALL NOT 声明 `activeTab`、`tabs`、`<all_urls>` 或任何远程代码。

#### Scenario: 权限集合固定
- **WHEN** 检查扩展 manifest
- **THEN** `permissions` 等于 `nativeMessaging`、`scripting`，`host_permissions` 等于 `http://*/*`、`https://*/*`

#### Scenario: 点击后才注入
- **WHEN** 用户未点击扩展图标
- **THEN** 扩展不向页面注入任何脚本

#### Scenario: 不声明通配主机权限
- **WHEN** 检查扩展 manifest
- **THEN** 不存在 `<all_urls>` 或 `*://*/*` 形式的主机权限

### Requirement: 固定扩展 ID
系统 SHALL 在 manifest 中写入固定的 `key` 字段，使扩展 ID 在每次加载时保持一致，并与 `BRIDGE_ALLOWED_ORIGINS` 中的条目匹配。

#### Scenario: 扩展 ID 稳定
- **WHEN** 同一份扩展被多次加载
- **THEN** 扩展 ID 保持不变

#### Scenario: 与白名单一致
- **WHEN** 扩展连接 Native Messaging host
- **THEN** 扩展 ID 出现在 host 的 `allowed_origins` 中

### Requirement: 原生消息连接
扩展 SHALL 通过 `chrome.runtime.connectNative('com.keynest.app.bridge')` 与 host 通信，请求为 `{ protocolVersion, requestId, type, payload }`，并 SHALL 校验响应的 `protocolVersion` 与 `requestId`。

#### Scenario: 连接并查询
- **WHEN** 扩展向 host 发送 `GET_MATCHES`
- **THEN** host 返回同一 `requestId` 的响应

#### Scenario: 协议版本不匹配
- **WHEN** 响应中的 `protocolVersion` 与扩展不一致
- **THEN** 扩展显示固定版本错误，不展示任何凭据数据

#### Scenario: requestId 不匹配
- **WHEN** 响应中的 `requestId` 与请求不一致
- **THEN** 扩展丢弃该响应并显示固定错误

### Requirement: 查询匹配凭据
用户点击扩展图标后，扩展 SHALL 读取当前标签页 origin，发送 `GET_MATCHES`，并按返回顺序展示凭据名称、类型、用户名与账号项数量；SHALL NOT 展示密码、PIN、卡号或备注。

#### Scenario: 展示匹配列表
- **WHEN** 当前页面存在匹配凭据
- **THEN** popup 按 host 返回顺序展示凭据名称、类型、用户名与账号项数量

#### Scenario: 列表不含秘密
- **WHEN** popup 展示匹配列表
- **THEN** 列表中不出现密码、PIN、卡号或备注全文

#### Scenario: 无匹配凭据
- **WHEN** 当前站点没有匹配凭据
- **THEN** popup 显示固定空状态，不提供填充入口

### Requirement: 填充流程
用户选择一条凭据后，扩展 SHALL 发送 `GET_FILL_DATA` 获取用户名与密码，并在用户确认后填充到当前页面；填充 SHALL 只作用于用户选中的凭据。

#### Scenario: 选择后填充
- **WHEN** 用户选择一条凭据并确认填充
- **THEN** 扩展把该凭据的用户名与密码写入当前页面的登录表单

#### Scenario: 取消不填充
- **WHEN** 用户在确认前关闭 popup 或取消
- **THEN** 页面字段保持不变

#### Scenario: 只填充选中凭据
- **WHEN** 列表中有多条凭据且用户只选择其中一条
- **THEN** 只有被选中凭据的用户名与密码被写入页面

### Requirement: 错误状态
扩展 SHALL 在应用未运行、未解锁、协议版本不匹配、超时、页面非 HTTP(S) 或无匹配凭据时显示固定错误文案，SHALL NOT 显示原始错误对象或消息内容。

#### Scenario: 应用未运行
- **WHEN** host 返回 `E_APP_NOT_RUNNING`
- **THEN** popup 显示「应用未运行，请先打开钥匣」

#### Scenario: 未解锁
- **WHEN** host 返回 `E_LOCKED`
- **THEN** popup 显示「密码库已锁定，请先解锁」

#### Scenario: 超时
- **WHEN** host 返回 `E_TIMEOUT`
- **THEN** popup 显示固定超时提示，不展示部分数据

#### Scenario: 非 HTTP 页面
- **WHEN** 当前标签页不是 `http` 或 `https`
- **THEN** popup 显示固定提示，不发送 `GET_MATCHES`

### Requirement: 清理与生命周期
popup 关闭、超时或切换标签页后，扩展 SHALL 清空已获取的凭据摘要与填充数据，SHALL NOT 在 `chrome.storage`、`localStorage` 或 `indexedDB` 中持久化任何明文。

#### Scenario: popup 关闭清理
- **WHEN** 用户关闭 popup
- **THEN** 已获取的凭据摘要与填充数据从内存中清除

#### Scenario: 不持久化明文
- **WHEN** 扩展完成一次查询与填充
- **THEN** `chrome.storage`、`localStorage` 与 `indexedDB` 中都不存在凭据内容

#### Scenario: 切换标签页清理
- **WHEN** 用户切换到其他标签页后重新打开 popup
- **THEN** 扩展按新标签页的 origin 重新查询，不复用上一次结果

### Requirement: 扩展安全边界
扩展 SHALL NOT 发起除 Native Messaging 之外的远程请求，SHALL NOT 注入第三方脚本，SHALL NOT 把凭据写入日志。

#### Scenario: 不发起远程请求
- **WHEN** 扩展完成一次查询与填充
- **THEN** 除与 Native Messaging host 的通信外不产生任何网络请求

#### Scenario: 不注入第三方脚本
- **WHEN** 扩展向页面注入 content script
- **THEN** 只注入随扩展打包的脚本，不加载远程代码

#### Scenario: 日志不含凭据
- **WHEN** 扩展处理查询或填充
- **THEN** `console` 输出中不出现用户名、密码或凭据 id