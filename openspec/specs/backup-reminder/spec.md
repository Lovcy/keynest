# backup-reminder Specification

## Purpose

定义只在本机计算的备份状态展示与首页提醒规则，帮助用户发现尚未导出备份的修改，同时避免自动上传、重复打扰或把备份状态写入密码库。

## Requirements

### Requirement: 备份状态计算

系统 SHALL 仅从当前 payload 的 `vault.lastExportedAt` 与 `vault.updatedAt` 计算备份状态：`updatedAt > lastExportedAt` 或 `lastExportedAt` 为空时视为存在未备份修改。计算 SHALL 仅在渲染进程内存中完成，SHALL NOT 写入密码库、设置文件或日志，也 SHALL NOT 发起网络请求。

#### Scenario: 从未导出
- **WHEN** 密码库的 `lastExportedAt` 为空
- **THEN** 系统把当前密码库标记为存在未备份修改

#### Scenario: 导出后未再修改
- **WHEN** `lastExportedAt` 晚于或等于 `updatedAt`
- **THEN** 系统不标记未备份修改

#### Scenario: 导出后再次修改
- **WHEN** 用户在导出后修改凭据或密码库设置，使 `updatedAt` 晚于 `lastExportedAt`
- **THEN** 系统重新标记为存在未备份修改

### Requirement: 设置页备份状态

设置页 SHALL 展示最近导出时间、最近修改时间与是否存在未备份修改；从未导出 SHALL 显示为“从未导出”，时间 SHALL 使用本地时间格式。展示内容 SHALL NOT 包含凭据字段、完整路径或备注。

#### Scenario: 展示未备份状态
- **WHEN** 用户打开设置页且存在未备份修改
- **THEN** 界面显示“存在未备份修改”及最近导出、最近修改时间

#### Scenario: 已备份状态
- **WHEN** 最近导出时间不早于最近修改时间
- **THEN** 界面显示当前修改已导出

### Requirement: 首页备份提醒条

当备份提醒开关开启、存在未备份修改，且从未导出或距最近导出超过 7 天时，首页 SHALL 显示提醒条；其他情况 SHALL NOT 显示。提醒条 SHALL 提供打开导出对话框的操作，且 SHALL NOT 自动执行导出或上传。

#### Scenario: 满足条件显示提醒
- **WHEN** 开关开启、存在未备份修改且上次导出现在超过 7 天或从未导出
- **THEN** 首页显示备份提醒条并提供“去导出”操作

#### Scenario: 近期已导出不提醒
- **WHEN** 最近导出在 7 天内且其后没有修改
- **THEN** 首页不显示备份提醒条

#### Scenario: 开关关闭
- **WHEN** 用户关闭备份提醒开关
- **THEN** 首页立即停止显示提醒条，设置页仍可查看备份状态

### Requirement: 提醒条会话内关闭

用户 SHALL 能关闭首页备份提醒条；关闭后 SHALL 在当前应用运行期间保持隐藏，应用重启后若条件仍满足 SHALL 可再次显示。关闭状态 SHALL NOT 写入密码库或设置文件，也 SHALL NOT 修改 `lastExportedAt`。

#### Scenario: 关闭后本次运行不再显示
- **WHEN** 用户关闭备份提醒条后继续使用应用
- **THEN** 本次运行期间首页不再显示该提醒条

#### Scenario: 重启后再次提醒
- **WHEN** 应用重启且仍存在未备份修改并满足提醒条件
- **THEN** 首页再次显示提醒条

#### Scenario: 关闭不改变备份时间
- **WHEN** 用户关闭提醒条
- **THEN** `lastExportedAt`、`updatedAt` 与密码库文件保持不变
