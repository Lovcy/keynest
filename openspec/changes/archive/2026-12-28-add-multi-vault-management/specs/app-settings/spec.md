# Spec Delta

## MODIFIED Requirements

### Requirement: 应用设置本地持久化

系统 SHALL 把应用级设置保存到用户数据目录下的 `settings.json`（免安装模式为可执行文件旁 `data/settings.json`），内容仅包含主题、启动行为、最近密码库路径、密码库清单的路径与别名、备份提醒开关等非敏感字段；SHALL NOT 写入密码、凭据、备注、剪贴板内容或任何密钥材料。写入 SHALL 使用临时文件后原子替换，失败时保留原文件并返回固定错误。

#### Scenario: 首次运行使用默认值

- **WHEN** 应用启动且不存在 `settings.json`
- **THEN** 系统使用默认设置启动，不创建包含敏感信息的文件

#### Scenario: 保存并重新加载

- **WHEN** 用户修改应用设置后重新启动应用
- **THEN** 系统读取上次保存的设置并恢复到界面与启动行为

#### Scenario: 写入失败保留原设置

- **WHEN** 保存 `settings.json` 时磁盘写入或重命名失败
- **THEN** 系统返回固定保存错误，内存与磁盘中的旧设置保持不变

## ADDED Requirements

### Requirement: 密码库清单字段持久化

系统 SHALL 把密码库清单持久化到 `settings.json`，条目仅含绝对路径、本地别名、加入时间与最近打开时间。新增该字段 SHALL NOT 改变设置文件的版本标记，SHALL NOT 导致既有用户偏好被重置。

#### Scenario: 旧设置文件缺少清单字段

- **WHEN** 应用读取不含密码库清单字段的旧版 `settings.json`
- **THEN** 清单按空处理，其余设置项保持原值，不触发偏好重置

#### Scenario: 清单随设置一同持久化

- **WHEN** 用户登记或重命名密码库后重新启动应用
- **THEN** 清单内容与别名保持不变

#### Scenario: 清单不含敏感内容

- **WHEN** 系统写入 `settings.json`
- **THEN** 清单条目只包含路径、别名与时间戳，不包含凭据内容或密钥材料

### Requirement: 密码库清单容错恢复

系统 SHALL 在读取密码库清单时逐条校验字段类型；单条记录非法时 SHALL 丢弃该条并保留其余记录与其余设置项，SHALL NOT 因单条损坏而丢弃整个清单或阻止应用启动。

#### Scenario: 单条记录非法

- **WHEN** 清单中某条目的路径缺失或类型错误
- **THEN** 系统丢弃该条目，其余条目与其余设置项正常加载

#### Scenario: 别名非法

- **WHEN** 某条目的别名超过 64 字符或类型错误
- **THEN** 该条目的别名置为空，条目本身保留

#### Scenario: 路径重复

- **WHEN** 清单中存在大小写不同但指向同一路径的两条记录
- **THEN** 系统去重并保留最近打开时间较新的一条
