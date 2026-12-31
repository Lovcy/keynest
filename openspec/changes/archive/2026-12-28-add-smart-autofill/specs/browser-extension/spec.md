# Spec Delta

## ADDED Requirements

### Requirement: 页面内候选浮层

系统 SHALL 在用户聚焦密码输入框、且当前站点存在匹配凭据时，于页面内显示可点击入口。点击入口 SHALL 展开候选列表，每行显示凭据名与账号项用户名；用户点击某行后 SHALL 请求该凭据与账号项的填充字段并写入输入框。浮层 SHALL NOT 承载密码，密码 SHALL 只在用户点击候选后经桥接取得并立即写入输入框。填充 SHALL NOT 触发表单提交、按钮点击或回车。

#### Scenario: 聚焦密码框且存在匹配
- **WHEN** 用户聚焦页面上的密码输入框且当前站点有匹配凭据
- **THEN** 密码框附近出现带匹配数量的「钥匣」入口

#### Scenario: 聚焦普通输入框
- **WHEN** 用户聚焦文本框、搜索框等非密码字段
- **THEN** 页面内不出现任何入口，也不发起桥接查询

#### Scenario: 无匹配凭据
- **WHEN** 当前站点没有任何匹配凭据
- **THEN** 页面内不出现任何入口或提示

#### Scenario: 页面加载阶段
- **WHEN** 页面加载完成但用户尚未与密码框交互
- **THEN** 扩展不发起任何桥接查询，不显示任何浮层

#### Scenario: 多账号逐条列出
- **WHEN** 某条凭据含多个账号项
- **THEN** 浮层为该凭据的每个账号项显示独立一行，选择某行即填充该账号项

#### Scenario: 点击候选后填充
- **WHEN** 用户点击某条候选
- **THEN** 用户名与密码被写入对应输入框，浮层收起

#### Scenario: 填充不提交表单
- **WHEN** 填充完成
- **THEN** 表单未被提交，页面未跳转，也没有任何按钮被点击

#### Scenario: 桌面端已锁定
- **WHEN** 桌面端运行但会话处于锁定、欢迎页或未打开状态，用户点击入口
- **THEN** 浮层显示解锁引导文案，不列出任何凭据

#### Scenario: 桌面端未运行
- **WHEN** Native Messaging 宿主未运行
- **THEN** 不显示入口，也不弹出错误提示

#### Scenario: 浮层样式隔离
- **WHEN** 页面存在全局输入框或按钮样式
- **THEN** 浮层外观不受影响

## MODIFIED Requirements

### Requirement: 扩展清单与权限

系统 SHALL 提供 Manifest V3 扩展，`permissions` 只包含 `nativeMessaging` 与 `scripting`，`host_permissions` 只包含 `http://*/*` 与 `https://*/*`；SHALL NOT 声明 `activeTab`、`tabs`、`<all_urls>` 或任何远程代码。content script SHALL 通过 `chrome.scripting.registerContentScripts` 在运行时注册，SHALL NOT 写入 manifest 的 `content_scripts` 字段，且 SHALL NOT 注入到 iframe。

#### Scenario: 权限集合固定
- **WHEN** 检查扩展 manifest
- **THEN** `permissions` 等于 `nativeMessaging`、`scripting`，`host_permissions` 等于 `http://*/*`、`https://*/*`

#### Scenario: 点击后才注入
- **WHEN** 用户点击扩展图标
- **THEN** 扩展不再额外注入脚本——content script 已随页面加载注入；popup 的填充与字段捕获消息直接发往已存在的脚本

#### Scenario: 不静态声明 content script
- **WHEN** 检查扩展 manifest
- **THEN** 不存在 `content_scripts` 字段，content script 由运行时注册

#### Scenario: 注册幂等
- **WHEN** service worker 因重启而重复执行注册
- **THEN** 同一 content script 不被重复注册，页面内不出现两个浮层

#### Scenario: 不注入 iframe
- **WHEN** 扩展注册 content script
- **THEN** 注册参数限定为只注入顶层文档

#### Scenario: 不声明通配主机权限
- **WHEN** 检查扩展 manifest
- **THEN** 不存在 `<all_urls>` 或 `*://*/*` 形式的主机权限

### Requirement: 扩展安全边界

扩展 SHALL NOT 发起除 Native Messaging 之外的远程请求，SHALL NOT 注入第三方脚本，SHALL NOT 把凭据写入日志。登录字段捕获 SHALL 只读取登录表单字段，SHALL NOT 读取页面其他内容，捕获结果 SHALL NOT 写入日志。页面内浮层 SHALL NOT 承载密码，扩展 SHALL NOT 在 content script 中缓存填充结果。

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

#### Scenario: 浮层不含密码
- **WHEN** 浮层展开并列出候选
- **THEN** 浮层内不存在密码明文，也不存在密码类型的输入框

#### Scenario: 密码用后即弃
- **WHEN** content script 完成一次填充
- **THEN** 填充值只写入输入框，不在 content script 或 background 中保留副本
