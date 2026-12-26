# release-delivery Specification

## Purpose

定义 0.2.0 Windows 交付产物、打包安全约束、安装版与免安装版数据目录行为，以及可核对的交付验收报告，让其他用户无需开发环境即可安装和运行应用。

## Requirements

### Requirement: 0.2.0 双产物交付

系统 SHALL 以 `0.2.0` 版本产出 Windows x64 的 NSIS 安装包与 Portable 免安装包，两者 SHALL 使用同一应用代码与版本号；产物文件名 SHALL 包含产品名、版本号与目标类型，且 SHALL NOT 覆盖用户密码库。

#### Scenario: 生成安装包
- **WHEN** 开发者运行发行打包命令
- **THEN** `dist/` 下生成 NSIS 安装包与 Portable 可执行文件，版本均为 0.2.0

#### Scenario: 产物可启动
- **WHEN** 运行安装后的应用或 Portable 可执行文件
- **THEN** 应用进入欢迎页，不显示开发工具或调试入口

### Requirement: 打包安全与完整性

打包 SHALL 启用 asar，只包含运行时产物、资源与必要清单，SHALL NOT 包含源代码、测试数据、开发依赖或明文凭据；应用 SHALL NOT 启用自动更新、遥测或网络请求。产物无代码签名时，交付文档 SHALL 明确提示 Windows SmartScreen 可能出现“未知发布者”，并提供 SHA-256 校验值。

#### Scenario: 检查打包内容
- **WHEN** 检查 asar 与安装目录
- **THEN** 不包含 `src/`、`src/test/`、测试夹具、源码映射或真实凭据

#### Scenario: 无签名产物提示
- **WHEN** 用户首次运行未签名产物
- **THEN** 交付文档说明可能出现 SmartScreen 警告，并给出校验哈希，不宣称无警告安装

### Requirement: 数据目录与升级保护

安装版 SHALL 把应用数据写入 `%APPDATA%/KeyNest/`，密码库默认位于用户文档目录；免安装版 SHALL 检测可执行文件旁的 `data/` 并在其中保存应用数据与默认密码库。安装升级 SHALL 只覆盖程序文件，SHALL NOT 修改或删除已有 `.vault`、`settings.json` 或日志。

#### Scenario: 免安装版数据位置
- **WHEN** 用户运行 Portable 产物并创建设置或密码库
- **THEN** 数据写入可执行文件旁 `data/`，复制整个目录即可迁移

#### Scenario: 安装版升级
- **WHEN** 用户升级安装包版本
- **THEN** 已有密码库、设置与最近密码库列表保持可用，不被覆盖

### Requirement: 交付验收报告

交付 SHALL 包含验收报告，记录版本、构建命令、单元/集成/E2E/性能结果、产物路径与 SHA-256、执行环境及未验证项；报告 SHALL NOT 包含密码、凭据、用户数据或完整敏感路径。

#### Scenario: 报告可核对
- **WHEN** 用户查看交付验收报告
- **THEN** 可以按报告中的命令与哈希核对产物，并看到未验证或未达标项

#### Scenario: 报告不含敏感数据
- **WHEN** 检查验收报告与测试输出
- **THEN** 不出现密码、PIN、卡号、用户名、备注或真实密码库内容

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
