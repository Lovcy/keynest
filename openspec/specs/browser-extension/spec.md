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
用户点击扩展图标后，扩展 SHALL 读取当前标签页 origin，发送 `GET_MATCHES`，并按返回顺序展示凭据名称、类型、用户名与账号项数量；SHALL NOT 展示密码、PIN、卡号或备注。当前站点没有匹配凭据时，popup SHALL 仍提供「保存到钥匣」入口。

#### Scenario: 展示匹配列表
- **WHEN** 当前页面存在匹配凭据
- **THEN** popup 按 host 返回顺序展示凭据名称、类型、用户名与账号项数量

#### Scenario: 列表不含秘密
- **WHEN** popup 展示匹配列表
- **THEN** 列表中不出现密码、PIN、卡号或备注全文

#### Scenario: 无匹配凭据
- **WHEN** 当前站点没有匹配凭据
- **THEN** popup 显示固定空状态，不提供填充入口，但提供「保存到钥匣」入口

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

### Requirement: 保存表单
popup SHALL 提供「保存到钥匣」表单，字段为凭据名称、类型、用户名、密码、站点 URL 与标签。站点 URL SHALL 默认填入当前标签页 origin，标签 SHALL 支持从既有标签中选择并直接输入新标签名。表单中的密码输入框 SHALL 默认遮挡。

#### Scenario: 打开保存表单
- **WHEN** 用户在 popup 中点击「保存到钥匣」
- **THEN** popup 展示保存表单，站点 URL 为当前标签页 origin，类型默认为「网站」

#### Scenario: 选择既有标签
- **WHEN** 用户在标签选择器中选中一个既有标签并提交
- **THEN** 保存请求携带该标签名称

#### Scenario: 输入新标签
- **WHEN** 用户输入一个既有标签中不存在的名称并提交
- **THEN** 保存请求携带该标签名称，由密码库侧决定新建

#### Scenario: 密码默认遮挡
- **WHEN** popup 展示保存表单
- **THEN** 密码输入框为遮挡状态，需要用户显式操作才显示

### Requirement: 登录字段捕获与预填
用户点击扩展图标后，扩展 SHALL 读取当前页面登录表单的用户名与密码字段并预填到保存表单；读取 SHALL 只发生在用户点击之后，SHALL NOT 读取登录表单以外的页面内容，SHALL NOT 自动提交表单。

#### Scenario: 捕获并预填
- **WHEN** 用户点击扩展图标且当前页面存在登录表单
- **THEN** 保存表单的用户名与密码字段被预填为页面上的输入值

#### Scenario: 无登录表单
- **WHEN** 当前页面不存在密码输入框
- **THEN** 保存表单的用户名与密码字段留空，不显示错误

#### Scenario: 捕获不提交表单
- **WHEN** 扩展完成登录字段捕获
- **THEN** 页面表单不被提交，也不触发登录请求

#### Scenario: 捕获内容不落盘
- **WHEN** 用户关闭 popup 而未保存
- **THEN** 捕获到的用户名与密码从内存中清除，不写入 `chrome.storage`、`localStorage` 或 `indexedDB`

### Requirement: 保存结果与错误状态
保存完成后 popup SHALL 显示固定结果文案；同名冲突、锁定、超时、界面不可达与保存失败 SHALL 分别显示固定错误文案，SHALL NOT 显示原始错误对象或消息内容。

#### Scenario: 保存成功
- **WHEN** 保存请求成功
- **THEN** popup 显示固定成功文案，并清空表单中的密码字段

#### Scenario: 同名已存在
- **WHEN** host 返回已存在错误
- **THEN** popup 显示固定文案「该站点下已存在相同用户名的账号」，不显示既有凭据的密码

#### Scenario: 保存期间锁定
- **WHEN** host 返回锁定错误
- **THEN** popup 显示「密码库已锁定，请先解锁」

#### Scenario: 界面不可达
- **WHEN** host 返回超时错误
- **THEN** popup 显示固定超时提示，不显示部分结果

### Requirement: 清理与生命周期
popup 关闭、超时或切换标签页后，扩展 SHALL 清空已获取的凭据摘要、填充数据与保存表单内容，SHALL NOT 在 `chrome.storage`、`localStorage` 或 `indexedDB` 中持久化任何明文。

#### Scenario: popup 关闭清理
- **WHEN** 用户关闭 popup
- **THEN** 已获取的凭据摘要、填充数据与保存表单内容从内存中清除

#### Scenario: 不持久化明文
- **WHEN** 扩展完成一次查询、填充或保存
- **THEN** `chrome.storage`、`localStorage` 与 `indexedDB` 中都不存在凭据内容

#### Scenario: 切换标签页清理
- **WHEN** 用户切换到其他标签页后重新打开 popup
- **THEN** 扩展按新标签页的 origin 重新查询，不复用上一次结果

### Requirement: 扩展安全边界
扩展 SHALL NOT 发起除 Native Messaging 之外的远程请求，SHALL NOT 注入第三方脚本，SHALL NOT 把凭据写入日志。登录字段捕获 SHALL 只读取登录表单字段，SHALL NOT 读取页面其他内容，捕获结果 SHALL NOT 写入日志。

#### Scenario: 不发起远程请求
- **WHEN** 扩展完成一次查询、填充或保存
- **THEN** 除与 Native Messaging host 的通信外不产生任何网络请求

#### Scenario: 不注入第三方脚本
- **WHEN** 扩展向页面注入 content script
- **THEN** 只注入随扩展打包的脚本，不加载远程代码

#### Scenario: 日志不含凭据
- **WHEN** 扩展处理查询、填充或保存
- **THEN** `console` 输出中不出现用户名、密码或凭据 id

#### Scenario: 捕获范围受限
- **WHEN** 扩展执行登录字段捕获
- **THEN** 只读取登录表单的用户名与密码字段，不读取页面其他输入框或文本内容

### Requirement: 保存表单提交前校验
扩展 SHALL 在发送 `SAVE_CREDENTIAL` 前按与主进程一致的规则校验保存表单；校验不通过时 SHALL NOT 发送该请求，并 SHALL 在对应字段下显示固定中文提示、保留用户已输入的内容；校验通过后 SHALL 清除旧提示再发送请求。

#### Scenario: 名称为空
- **WHEN** 名称去除首尾空白后为空且用户点击「保存到钥匣」
- **THEN** 在名称字段下显示「请填写名称」，且不发送 `SAVE_CREDENTIAL`

#### Scenario: 名称过长
- **WHEN** 名称去除首尾空白后超过 100 个字符且用户点击「保存到钥匣」
- **THEN** 在名称字段下显示「名称不能超过 100 个字符」，且不发送 `SAVE_CREDENTIAL`

#### Scenario: 用户名为空
- **WHEN** 用户名为空且用户点击「保存到钥匣」
- **THEN** 在用户名字段下显示「请填写用户名」，且不发送 `SAVE_CREDENTIAL`

#### Scenario: 用户名过长
- **WHEN** 用户名超过 256 个字符且用户点击「保存到钥匣」
- **THEN** 在用户名字段下显示「用户名不能超过 256 个字符」，且不发送 `SAVE_CREDENTIAL`

#### Scenario: 密码过长
- **WHEN** 密码超过 1024 个字符且用户点击「保存到钥匣」
- **THEN** 在密码字段下显示「密码不能超过 1024 个字符」，且不发送 `SAVE_CREDENTIAL`

#### Scenario: 网站链接格式非法
- **WHEN** 网站链接非空、不超过 2048 个字符，但不是合法的 http/https 网址（含 `javascript:` 等非法协议或内嵌登录凭据）
- **THEN** 在网站链接字段下显示「网站链接格式不正确，请输入 http:// 或 https:// 开头的有效网址」，且不发送 `SAVE_CREDENTIAL`

#### Scenario: 网站链接过长
- **WHEN** 网站链接超过 2048 个字符
- **THEN** 在网站链接字段下显示「网站链接不能超过 2048 个字符」，且不发送 `SAVE_CREDENTIAL`

#### Scenario: 网站链接为空
- **WHEN** 网站链接为空且其他字段合法
- **THEN** 校验通过并发送 `SAVE_CREDENTIAL`

#### Scenario: 标签数量超限
- **WHEN** 拆分后的标签超过 20 个
- **THEN** 在标签字段下显示「标签最多填写 20 个」，且不发送 `SAVE_CREDENTIAL`

#### Scenario: 单个标签过长
- **WHEN** 任一标签超过 32 个字符
- **THEN** 在标签字段下显示「单个标签不能超过 32 个字符」，且不发送 `SAVE_CREDENTIAL`

#### Scenario: 多个字段同时不合法
- **WHEN** 名称与用户名同时不合法且用户点击「保存到钥匣」
- **THEN** 两个字段下分别显示各自提示，且不发送 `SAVE_CREDENTIAL`

#### Scenario: 校验通过后清除旧提示
- **WHEN** 表单先因不合法显示字段提示，用户修正后再次点击「保存到钥匣」
- **THEN** 旧提示被清除并发送 `SAVE_CREDENTIAL`