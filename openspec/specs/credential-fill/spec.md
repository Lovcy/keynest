# credential-fill Specification

## Purpose

定义扩展在当前页面定位登录表单字段并填充的规则，确保只填充用户选中的凭据、覆盖常见登录表单结构，同时不自动填充、不破坏页面原有事件。

## Requirements

### Requirement: 字段定位
扩展 SHALL 在当前页面定位密码输入框，并把同一表单中最近的用户名输入框作为用户名目标；定位 SHALL 优先使用 `autocomplete` 属性，其次使用输入框类型与位置。

#### Scenario: 标准登录表单
- **WHEN** 页面包含 `input[type=password]` 与其上方的 `input[type=text]`
- **THEN** 密码框被定位为密码目标，上方的文本框被定位为用户名目标

#### Scenario: autocomplete 优先
- **WHEN** 页面同时存在多个候选输入框，其中一个带 `autocomplete="username"`
- **THEN** 带 `autocomplete="username"` 的输入框被选为用户名目标

#### Scenario: 只有密码框
- **WHEN** 页面只有 `input[type=password]` 而没有用户名输入框
- **THEN** 只填充密码，用户名目标为空

#### Scenario: 多个密码框
- **WHEN** 页面包含多个 `input[type=password]`
- **THEN** 选择可见且未被禁用的第一个密码框作为目标

### Requirement: 填充行为
填充 SHALL 使用原生 value setter 写入用户名与密码，并派发 `input` 与 `change` 事件，使页面框架感知变更。

#### Scenario: 写入并派发事件
- **WHEN** 扩展填充用户名与密码
- **THEN** 目标输入框的 `value` 被更新，并收到 `input` 与 `change` 事件

#### Scenario: React 受控输入可感知
- **WHEN** 页面使用 React 受控输入框
- **THEN** 填充后 React 的 `onChange` 被触发，组件状态与输入框一致

#### Scenario: 不提交表单
- **WHEN** 扩展完成填充
- **THEN** 页面表单不会被自动提交，也不会触发登录请求

### Requirement: 登录字段捕获
扩展 SHALL 在用户点击扩展图标后读取当前页面登录表单的用户名与密码字段值，供 popup 的保存表单预填。字段定位 SHALL 复用与填充相同的规则（优先 `autocomplete` 属性，其次输入框类型与位置）；捕获 SHALL 只读取登录表单字段，SHALL NOT 读取页面其他内容，SHALL NOT 修改页面。

#### Scenario: 捕获登录字段
- **WHEN** 用户点击扩展图标且当前页面存在登录表单
- **THEN** 扩展读取该表单的用户名与密码输入框的值

#### Scenario: 复用字段定位规则
- **WHEN** 页面存在多个候选输入框，其中一个带 `autocomplete="username"`
- **THEN** 捕获与填充选中同一个输入框

#### Scenario: 无密码框时不为空
- **WHEN** 当前页面找不到 `input[type=password]`
- **THEN** 捕获结果为空，不修改页面

#### Scenario: 捕获不修改页面
- **WHEN** 扩展执行登录字段捕获
- **THEN** 页面输入框的值与事件状态保持不变

### Requirement: 不自动填充
扩展 SHALL NOT 在页面加载时自动填充或自动捕获；只有用户在 popup 中明确操作后才填充或读取登录字段。

#### Scenario: 页面加载不填充
- **WHEN** 用户打开登录页但未点击扩展
- **THEN** 页面输入框保持为空

#### Scenario: 用户选择后才填充
- **WHEN** 用户在 popup 中选择凭据并确认
- **THEN** 扩展才向页面写入用户名与密码

#### Scenario: 页面加载不捕获
- **WHEN** 用户打开登录页但未点击扩展
- **THEN** 扩展不读取页面上的任何输入框内容

### Requirement: 填充边界与失败
找不到密码输入框、页面不是 HTTP(S)、或目标位于跨域 iframe 时，扩展 SHALL 显示固定提示且不填充。

#### Scenario: 无密码框
- **WHEN** 当前页面找不到 `input[type=password]`
- **THEN** 扩展显示固定提示，不修改页面

#### Scenario: 非 HTTP 页面
- **WHEN** 当前页面是 `chrome://`、`file://` 或扩展页面
- **THEN** 扩展不注入 content script，也不填充

#### Scenario: 跨域 iframe
- **WHEN** 登录表单位于跨域 iframe 中
- **THEN** 扩展显示固定提示，不尝试跨域读取或填充

### Requirement: 捕获范围与失败
页面不是 HTTP(S)、或登录表单位于跨域 iframe 时，扩展 SHALL 显示固定提示且不捕获；捕获 SHALL NOT 把读到的值写入日志。

#### Scenario: 非 HTTP 页面不捕获
- **WHEN** 当前标签页不是 `http` 或 `https`
- **THEN** 扩展不读取页面内容，popup 显示固定提示

#### Scenario: 跨域 iframe 不捕获
- **WHEN** 登录表单位于跨域 iframe 内
- **THEN** 扩展不读取该 iframe 内容，popup 显示固定提示

#### Scenario: 捕获内容不落日志
- **WHEN** 扩展执行登录字段捕获
- **THEN** `console` 输出中不出现读到的用户名或密码