# Spec Delta

## MODIFIED Requirements

### Requirement: 关闭密码库

用户 SHALL 能关闭当前密码库并返回欢迎页；关闭 SHALL 释放会话与密钥、清除渲染层数据，但 SHALL NOT 删除本地 `.vault` 文件。关闭前系统 SHALL 先落盘当前库的未保存修改；落盘失败 SHALL 中止关闭并保持当前会话不变。

#### Scenario: 关闭后回到欢迎页

- **WHEN** 用户选择关闭密码库
- **THEN** 系统清除会话状态与密钥，界面返回欢迎页，文件仍保留在磁盘

#### Scenario: 关闭前落盘未保存修改

- **WHEN** 当前库存在尚未写入磁盘的修改时用户关闭密码库
- **THEN** 系统先把修改写入磁盘，再释放会话与密钥

#### Scenario: 落盘失败中止关闭

- **WHEN** 关闭前的落盘失败
- **THEN** 系统保持当前库解锁态并显示固定错误，不释放会话

## ADDED Requirements

### Requirement: 切换密码库时的会话清理

系统 SHALL 在切换到另一个密码库时清零当前库的 DEK、清空渲染进程的密码库数据、释放当前库的会话锁，并清理本应用仍持有的剪贴板内容。切换完成后系统 SHALL NOT 保留上一个库的明文、待保存任务或界面筛选状态。

#### Scenario: 切换后密钥已清零

- **WHEN** 用户从库 A 切换到库 B
- **THEN** 库 A 的 DEK 被清零，主进程不再持有库 A 的 payload

#### Scenario: 切换后旧库数据无法写入新库

- **WHEN** 切换完成后渲染进程残留的保存任务尝试写入
- **THEN** 主进程因密码库标识不匹配返回 `E_INVALID_PAYLOAD`，新库文件不被修改

#### Scenario: 切换后界面无残留

- **WHEN** 切换完成
- **THEN** 渲染进程的密码库数据为空、无待执行的保存任务、界面筛选已重置
