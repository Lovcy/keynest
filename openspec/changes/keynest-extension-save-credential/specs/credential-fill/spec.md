# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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