# Spec Delta

## MODIFIED Requirements

### Requirement: 应用设置本地持久化

系统 SHALL 把应用级设置保存到用户数据目录下的 `settings.json`（免安装模式为可执行文件旁 `data/settings.json`），内容仅包含主题、启动行为、最近密码库路径、密码库清单的路径与别名、备份提醒开关、自动备份开关与关闭窗口行为等非敏感字段；SHALL NOT 写入密码、凭据、备注、剪贴板内容或任何密钥材料。写入 SHALL 使用临时文件后原子替换，失败时保留原文件并返回固定错误。

#### Scenario: 首次运行使用默认值
- **WHEN** 应用启动且不存在 `settings.json`
- **THEN** 系统使用默认设置启动，不创建包含敏感信息的文件

#### Scenario: 保存并重新加载
- **WHEN** 用户修改应用设置后重新启动应用
- **THEN** 系统读取上次保存的设置并恢复到界面与启动行为

#### Scenario: 写入失败保留原设置
- **WHEN** 保存 `settings.json` 时磁盘写入或重命名失败
- **THEN** 系统返回固定保存错误，内存与磁盘中的旧设置保持不变

#### Scenario: 关闭窗口行为默认隐藏到托盘
- **WHEN** 升级前写入的 `settings.json` 不含 `closeToTray`
- **THEN** 系统按 `true` 处理，关闭窗口时隐藏到托盘

#### Scenario: 关闭窗口行为字段损坏
- **WHEN** `closeToTray` 存在但不是布尔值
- **THEN** 系统只回退该字段为 `true`，其余设置保持不变
