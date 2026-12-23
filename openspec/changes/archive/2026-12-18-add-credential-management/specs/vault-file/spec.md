# Spec Delta

## ADDED Requirements

### Requirement: 保存前数据一致性校验

系统 SHALL 在写入密码库前校验 payload：`vault.id` 与容器 Header 的 `vaultId` 一致，所有分类、标签、图片引用存在，凭据与账号项 ID 唯一，每条凭据至多一个默认账号项，图片 ID 与内容哈希及声明大小一致。校验失败 SHALL 返回 `E_INVALID_PAYLOAD`，SHALL NOT 写盘或替换原文件。

#### Scenario: 合法 payload 保存
- **WHEN** payload 的引用、ID、默认项与图片内容均一致
- **THEN** 系统按正常流程加密并原子写入文件

#### Scenario: 引用不存在
- **WHEN** 凭据引用了密码库中不存在的分类、标签或图片 ID
- **THEN** 系统返回 `E_INVALID_PAYLOAD`，磁盘文件与当前会话数据保持不变

#### Scenario: 多个默认账号项
- **WHEN** 同一条凭据中有两个账号项标记为默认
- **THEN** 系统拒绝保存并返回 `E_INVALID_PAYLOAD`

#### Scenario: 图片内容不匹配
- **WHEN** 图片资源的 ID 或声明大小与其实际内容哈希、字节长度不一致
- **THEN** 系统拒绝保存并返回 `E_INVALID_PAYLOAD`

#### Scenario: ID 不唯一
- **WHEN** 两条凭据使用相同 ID，或同一凭据内两个账号项使用相同 ID
- **THEN** 系统拒绝保存并返回 `E_INVALID_PAYLOAD`
