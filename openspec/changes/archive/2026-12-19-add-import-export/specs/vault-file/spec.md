# Spec Delta

## ADDED Requirements

### Requirement: 主密码轮换后的容器重写

系统 SHALL 在修改主密码时生成新的随机 salt 与 KEK，用新 KEK 重新包裹原有 DEK，并使用该 DEK 与新 Header 重新加密 payload。写入 SHALL 继续使用临时文件、fsync 与重命名；轮换失败 SHALL 保留原文件与当前会话密钥状态，旧主密码不得解锁新文件。

#### Scenario: 新密码生效
- **WHEN** 用户成功修改主密码后关闭并重新打开密码库
- **THEN** 旧主密码无法解锁，新主密码可以解锁且 payload 内容保持一致

#### Scenario: 轮换失败保留原文件
- **WHEN** 新容器写入或重命名失败
- **THEN** 系统返回 `E_SAVE_FAILED`，原 `.vault` 文件仍可用旧主密码解锁

#### Scenario: 轮换保留 DEK
- **WHEN** 修改主密码成功
- **THEN** 当前会话无需重新输入新密码即可继续使用，DEK 与 payload 数据不因轮换改变

### Requirement: 改密前与兜底备份

系统 SHALL 在修改主密码前创建当前文件的 `pre-rekey` 备份并保留最近 3 份；SHALL 在每次会话首次成功打开或解锁后，若 `.bak` 不存在或早于 24 小时，把当前 `.vault` 复制为 `<vault>.bak`，每会话最多一次。系统 SHALL NOT 在打开失败时自动用 `.bak` 覆盖主文件。

#### Scenario: 改密前备份
- **WHEN** 用户确认修改主密码
- **THEN** 系统先创建带时间戳的 `pre-rekey` 备份，再写入新容器

#### Scenario: 兜底备份刷新
- **WHEN** 会话首次成功打开密码库且 `.bak` 缺失或超过 24 小时
- **THEN** 系统创建或刷新 `.bak`，此后同一会话不再重复创建

#### Scenario: 不自动恢复
- **WHEN** 主文件损坏但 `.bak` 存在
- **THEN** 系统提示可从备份恢复，不自动覆盖主文件

#### Scenario: 备份保留上限
- **WHEN** 已有 3 份 `pre-rekey` 备份后再次修改主密码
- **THEN** 系统创建新备份并清理最旧的一份，始终保留最近 3 份
