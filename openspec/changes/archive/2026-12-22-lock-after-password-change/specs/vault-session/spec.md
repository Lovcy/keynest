# Spec Delta

## MODIFIED Requirements

### Requirement: 修改主密码

系统 SHALL 仅在解锁状态允许修改主密码。用户 SHALL 输入旧密码、新密码（至少 8 字符）与确认；旧密码错误 SHALL 返回 `E_BAD_PASSWORD_OR_CORRUPT` 且会话保持解锁、文件不变；新密码不合法或两次不一致 SHALL 返回 `E_INVALID_INPUT`。修改成功后系统 SHALL 在短暂成功提示后锁定当前会话并返回锁定页，锁定页 SHALL 提示“主密码已修改，请使用新主密码解锁”；锁定后仅新密码可解锁。

#### Scenario: 成功修改主密码

- **WHEN** 解锁状态下用户输入正确旧密码与合法的两次新密码
- **THEN** 系统完成密钥轮换与文件重写，显示“主密码已更新”，随后锁定会话并回到锁定页，提示使用新主密码解锁

#### Scenario: 旧密码错误

- **WHEN** 用户输入的旧密码无法解包当前 DEK
- **THEN** 系统返回 `E_BAD_PASSWORD_OR_CORRUPT`，会话仍为解锁，文件与密钥状态不变

#### Scenario: 新密码不合法

- **WHEN** 新密码少于 8 字符或两次输入不一致
- **THEN** 系统返回 `E_INVALID_INPUT`，不创建备份、不写文件

#### Scenario: 锁定状态拒绝改密

- **WHEN** 密码库处于锁定或未解锁状态时调用修改主密码
- **THEN** 系统返回 `E_LOCKED`，不读取或写入任何密码库内容

#### Scenario: 密码输入遮挡

- **WHEN** 用户打开修改主密码表单
- **THEN** 旧密码、新密码与确认输入框默认遮挡显示

#### Scenario: 修改后旧密码失效

- **WHEN** 修改成功且会话已锁定后使用旧密码解锁
- **THEN** 系统返回 `E_BAD_PASSWORD_OR_CORRUPT` 并保持锁定；使用新密码可成功解锁
