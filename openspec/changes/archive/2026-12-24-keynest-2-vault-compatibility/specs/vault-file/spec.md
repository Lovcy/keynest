# Spec Delta

## MODIFIED Requirements

### Requirement: 原子保存与外部修改检测
系统 SHALL 在目标文件同目录创建临时文件，完整写入、fsync 后通过重命名覆盖目标文件；任一步失败 SHALL 保留原文件不变并返回 `E_SAVE_FAILED`。保存前系统 SHALL 比较打开时记录的 mtime 与 size，发现外部修改时 SHALL 返回 `E_FILE_MODIFIED` 且不覆盖文件。系统 SHALL 在写入前获取该文件的跨进程排他锁，锁冲突时 SHALL 返回 `E_FILE_LOCKED` 且不覆盖文件。

#### Scenario: 成功保存
- **WHEN** 用户提交需要保存的修改且磁盘写入成功
- **THEN** 目标 `.vault` 文件被完整替换，临时文件被清理

#### Scenario: 写入失败保留原文件
- **WHEN** 临时文件写入或重命名失败
- **THEN** 系统返回 `E_SAVE_FAILED`，原 `.vault` 文件内容保持不变

#### Scenario: 外部修改拒绝保存
- **WHEN** 保存前检测到文件 mtime 或 size 与打开时记录不一致
- **THEN** 系统返回 `E_FILE_MODIFIED`，由用户决定重新加载或覆盖

#### Scenario: 锁冲突拒绝保存
- **WHEN** 另一进程持有同一 `.vault` 的写入锁
- **THEN** 系统返回 `E_FILE_LOCKED`，不覆盖文件，当前会话数据不变

### Requirement: 主密码轮换后的容器重写

系统 SHALL 在修改主密码时生成新的随机 salt 与 KEK，用新 KEK 重新包裹原有 DEK，并使用该 DEK 与新 Header 重新加密 payload。写入 SHALL 继续使用临时文件、fsync 与重命名；轮换失败 SHALL 保留原文件与当前会话密钥状态，旧主密码不得解锁新文件。写入前系统 SHALL 获取该文件的跨进程排他锁。

#### Scenario: 新密码生效
- **WHEN** 用户成功修改主密码后关闭并重新打开密码库
- **THEN** 旧主密码无法解锁，新主密码可以解锁且 payload 内容保持一致

#### Scenario: 轮换失败保留原文件
- **WHEN** 新容器写入或重命名失败
- **THEN** 系统返回 `E_SAVE_FAILED`，原 `.vault` 文件仍可用旧主密码解锁

#### Scenario: 轮换保留 DEK
- **WHEN** 修改主密码成功
- **THEN** 当前会话无需重新输入新密码即可继续使用，DEK 与 payload 数据不因轮换改变

#### Scenario: 轮换时锁冲突
- **WHEN** 修改主密码时另一进程持有同一 `.vault` 的写入锁
- **THEN** 系统返回 `E_FILE_LOCKED`，不写入文件，会话密钥状态不变