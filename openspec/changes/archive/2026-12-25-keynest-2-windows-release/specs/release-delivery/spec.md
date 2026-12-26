# Spec Delta

## ADDED Requirements

### Requirement: GitHub Releases 历史版本分发

系统 SHALL 以 GitHub Releases 作为唯一分发渠道，为每个发布版本创建一个 Release；Release 资产 SHALL 包含 Windows x64 NSIS 安装包、Portable 免安装包、SHA-256 校验和清单与版本说明。历史版本的 Release SHALL 长期保留且可下载，SHALL NOT 因新版本发布而删除或覆盖旧资产。

#### Scenario: 发布新版本

- **WHEN** 开发者为一个新版本创建 Release
- **THEN** 该 Release 包含 NSIS 安装包、Portable 包、校验和清单与版本说明，且版本号与安装包内版本一致

#### Scenario: 历史版本可下载

- **WHEN** 用户打开发布历史中的任一旧版本
- **THEN** 仍可下载该版本的全部资产，旧 Release 未被删除或替换

### Requirement: 发布物料完整性

每个 Release SHALL 附带版本说明、隐私政策、安全说明和第三方依赖许可证清单。隐私政策 SHALL 说明应用不联网、不上传数据、不收集遥测；安全说明 SHALL 指向漏洞报告渠道；许可证清单 SHALL 列出全部运行时与构建依赖及其许可证。上述文档 SHALL NOT 包含用户数据、凭据或完整敏感路径。

#### Scenario: 物料随 Release 发布

- **WHEN** 检查任一 Release 的资产与文档
- **THEN** 可找到版本说明、隐私政策、安全说明与第三方依赖许可证清单

#### Scenario: 物料不含敏感信息

- **WHEN** 检查发布物料
- **THEN** 不出现用户数据、凭据、密码库内容或完整敏感路径

### Requirement: 真实安装升级卸载验收

发布验收 SHALL 使用真实 NSIS 安装包执行安装、覆盖升级与卸载三态验证，而不是仅运行解包产物。安装与覆盖升级 SHALL NOT 修改或删除已有 `.vault`、设置或备份；卸载 SHALL NOT 删除用户密码库、设置与备份，且 SHALL 清理 Native Messaging 注册表项。验收结果 SHALL 记录在交付报告中。

#### Scenario: 覆盖升级保留数据

- **WHEN** 在新版本安装包覆盖升级后启动应用
- **THEN** 升级前创建的密码库、设置与最近密码库列表仍可正常使用

#### Scenario: 卸载保留用户数据

- **WHEN** 用户通过系统卸载程序卸载应用
- **THEN** 密码库、设置与备份文件保留在原位置，Native Messaging 注册表项被清理

### Requirement: 手动更新与校验和验证

应用 SHALL NOT 在运行时检查或下载更新；更新 SHALL 由用户从 Releases 页面手动下载安装包覆盖安装。发布文档 SHALL 提供 SHA-256 校验步骤，说明如何核对下载的安装包与校验和清单是否一致；文档 SHALL NOT 宣称自动更新能力。

#### Scenario: 手动更新步骤

- **WHEN** 用户阅读更新说明
- **THEN** 可看到从 Releases 下载安装包、覆盖安装、核对校验和的具体步骤

#### Scenario: 校验和不匹配

- **WHEN** 用户下载的安装包 SHA-256 与清单不一致
- **THEN** 文档说明应重新下载，不继续安装