# Spec Delta

## ADDED Requirements

### Requirement: 自动备份设置
系统 SHALL 提供「自动备份」开关，默认开启，并持久化到 `settings.json`。关闭后系统 SHALL NOT 生成自动备份，手动备份仍可用。该设置 SHALL NOT 包含备份路径、密码或任何凭据内容。

#### Scenario: 默认开启
- **WHEN** 用户首次安装或设置文件缺少该字段
- **THEN** 自动备份开关为开启状态

#### Scenario: 关闭后不生成自动备份
- **WHEN** 用户关闭自动备份开关并保存凭据
- **THEN** 系统不再生成自动备份

#### Scenario: 设置持久化
- **WHEN** 用户切换自动备份开关并重启应用
- **THEN** 开关状态保持不变

#### Scenario: 手动备份不受影响
- **WHEN** 自动备份开关关闭
- **THEN** 用户仍可在备份中心手动生成备份