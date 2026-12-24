# Spec Delta

## MODIFIED Requirements

### Requirement: 打开与解锁
系统 SHALL 允许用户通过系统文件对话框选择 `.vault` 文件，先校验容器 Header 并进入锁定态，再要求输入主密码解锁。密码错误 SHALL 保持锁定态并返回统一错误；解锁成功后 SHALL 返回完整 payload 并恢复会话；解锁失败 SHALL NOT 覆盖文件或产生部分数据。解锁时若 payload 版本低于当前目标版本，系统 SHALL 先创建加密备份再自动迁移；迁移失败 SHALL 保持锁定态且不返回部分数据。

#### Scenario: 打开有效文件进入锁定态
- **WHEN** 用户选择结构有效的 `.vault` 文件
- **THEN** 系统读取 Header、记录文件路径与 mtime/size，并进入锁定态

#### Scenario: 正确密码解锁
- **WHEN** 锁定态下用户输入正确主密码
- **THEN** 系统解密 payload、返回完整数据，并将会话置为 unlocked

#### Scenario: 错误密码保持锁定
- **WHEN** 用户输入错误主密码
- **THEN** 系统返回 `E_BAD_PASSWORD_OR_CORRUPT`，会话仍为 locked 且无 payload

#### Scenario: 刷新后恢复会话状态
- **WHEN** 渲染进程重新加载并调用 `vault:get-session`
- **THEN** 系统返回当前状态、文件路径与密码库名称，不返回任何密钥或 payload 明文

#### Scenario: 解锁旧版本自动迁移
- **WHEN** 解锁的 payload 版本低于当前目标版本
- **THEN** 系统先创建加密备份再自动迁移，成功后返回迁移后的 payload 并置为 unlocked

#### Scenario: 迁移失败保持锁定
- **WHEN** 解锁过程中的自动迁移失败
- **THEN** 系统保持锁定态，不返回 payload，原文件不变