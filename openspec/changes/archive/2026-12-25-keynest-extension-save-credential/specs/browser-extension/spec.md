# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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