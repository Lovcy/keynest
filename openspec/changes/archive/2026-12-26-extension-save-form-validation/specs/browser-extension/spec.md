# Spec Delta

## ADDED Requirements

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
