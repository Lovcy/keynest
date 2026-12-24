# vault-migration Specification

## Purpose

定义 `.vault` payload `schemaVersion` 的检测、迁移注册与幂等执行、迁移前加密备份与失败回滚契约，使旧版本密码库能在不破坏原文件的前提下升级到当前版本。

## Requirements

### Requirement: payload 版本检测
系统 SHALL 在解密 payload 后读取其 `schemaVersion` 并与当前实现支持的目标版本比较。版本等于目标版本时 SHALL 直接使用；低于目标版本且存在迁移路径时 SHALL 进入迁移流程；高于目标版本时 SHALL 返回 `E_UNSUPPORTED_VERSION` 且不写回任何数据。

#### Scenario: 当前版本直接使用
- **WHEN** 解锁的 payload `schemaVersion` 等于当前目标版本
- **THEN** 系统不执行迁移，直接返回 payload

#### Scenario: 旧版本进入迁移
- **WHEN** payload `schemaVersion` 低于当前目标版本且存在迁移路径
- **THEN** 系统进入迁移流程

#### Scenario: 更高版本拒绝
- **WHEN** payload `schemaVersion` 高于当前目标版本
- **THEN** 系统返回 `E_UNSUPPORTED_VERSION`，不修改文件

### Requirement: 迁移注册与幂等执行
系统 SHALL 以版本为键注册迁移函数并按版本顺序逐级执行；每个迁移 SHALL 幂等，同一输入重复执行产生相同结果。迁移 SHALL 在内存中完成，SHALL NOT 在迁移过程中把明文写入磁盘。

#### Scenario: 逐级迁移
- **WHEN** 存在从版本 1 到版本 3 的两级迁移
- **THEN** 系统依次执行 1→2、2→3，最终得到版本 3 的 payload

#### Scenario: 幂等重试
- **WHEN** 同一迁移对同一输入执行两次
- **THEN** 两次结果一致，不产生重复数据

#### Scenario: 缺少迁移路径
- **WHEN** 旧版本到目标版本之间缺少迁移函数
- **THEN** 系统返回 `E_FILE_CORRUPT`，保留原文件

### Requirement: 迁移前加密备份
系统 SHALL 在执行迁移前创建当前 `.vault` 文件的加密备份，复用既有备份机制（同目录、保留最近 3 份）。备份失败 SHALL 中止迁移并保留原文件。

#### Scenario: 迁移前备份
- **WHEN** 系统即将执行迁移
- **THEN** 先创建带时间戳的加密备份，再继续迁移

#### Scenario: 备份失败中止
- **WHEN** 迁移前备份创建失败
- **THEN** 系统返回 `E_SAVE_FAILED`，不执行迁移，原文件不变

### Requirement: 迁移失败保原文件
系统 SHALL 在内存中完成迁移并校验结果，只有校验通过才写入新临时文件并原子替换；任一步失败 SHALL 保留原 `.vault` 文件与当前会话数据不变。

#### Scenario: 迁移校验失败
- **WHEN** 迁移后的 payload 未通过完整性校验
- **THEN** 系统返回 `E_INVALID_PAYLOAD`，原文件与当前会话不变

#### Scenario: 迁移写入失败
- **WHEN** 迁移结果写入或重命名失败
- **THEN** 系统保留原文件并返回 `E_SAVE_FAILED`

### Requirement: 解锁时自动迁移
系统 SHALL 在解锁流程中检测到旧版本 payload 时自动执行迁移（先备份），成功后返回迁移后的 payload 与迁移状态；迁移失败 SHALL 保持锁定态且不返回部分数据。

#### Scenario: 解锁自动迁移
- **WHEN** 用户解锁一个旧版本密码库
- **THEN** 系统先备份再迁移，成功后返回迁移后的 payload 并置为 unlocked

#### Scenario: 迁移失败保持锁定
- **WHEN** 解锁过程中的迁移失败
- **THEN** 系统保持锁定态，不返回 payload，原文件不变

### Requirement: 迁移结果可观测
系统 SHALL 在迁移发生时向渲染层返回非敏感的迁移状态（是否发生迁移、目标版本），SHALL NOT 返回任何凭据内容或密钥。

#### Scenario: 返回迁移状态
- **WHEN** 解锁触发了一次迁移
- **THEN** 解锁结果包含迁移状态字段，且不含凭据明文