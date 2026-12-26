# Spec Delta

## MODIFIED Requirements

### Requirement: 最近使用记录

系统 SHALL 在用户打开凭据详情，或成功复制字段、打开网站、快捷登录时，把该凭据的 `lastUsedAt` 更新为当前时间，并随密码库保存；仅在解锁状态记录，操作失败或仅浏览首页、搜索结果 SHALL NOT 更新最近使用时间。

#### Scenario: 打开详情更新
- **WHEN** 用户打开一条凭据详情
- **THEN** 该凭据的 `lastUsedAt` 更新，并出现在最近使用区块

#### Scenario: 快捷操作更新
- **WHEN** 用户成功复制字段、打开网站或执行快捷登录
- **THEN** 该凭据的 `lastUsedAt` 更新

#### Scenario: 浏览不更新
- **WHEN** 用户只浏览首页或搜索结果但没有打开详情或执行快捷操作
- **THEN** 相关凭据的 `lastUsedAt` 保持不变

#### Scenario: 操作失败不更新
- **WHEN** 复制、打开网站或快捷登录失败
- **THEN** 该凭据的 `lastUsedAt` 保持不变

#### Scenario: 重新解锁后保持
- **WHEN** 用户打开详情后锁定并重新解锁
- **THEN** 该凭据仍按上次打开时间出现在最近使用中
