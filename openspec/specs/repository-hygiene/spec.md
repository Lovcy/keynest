# repository-hygiene Specification

## Purpose

定义公开仓库的内容红线、开源必备文件以及文档与构建配置的一致性要求，确保仓库及其全部历史提交都不含真实凭据、私钥证书、内部网络信息、员工邮箱或开发机指纹，并让新克隆者无需额外说明即可上手、上报安全问题并核对交付产物。

## Requirements

### Requirement: 仓库内容红线

仓库（含全部历史提交）SHALL NOT 包含真实凭据、私钥或证书、环境变量文件、内部网络地址、企业内部域名、员工个人邮箱、开发机硬件指纹或本机用户目录路径。文档与测试夹具中的网络地址 SHALL 使用 `example.test`、 RFC 5737 文档网段或私有网段通用示例。

#### Scenario: 内部需求文档

- **WHEN** 任何历史提交或工作区文件包含企业内部需求文档、内部系统截图或内部工作流说明
- **THEN** 该文件 SHALL 从历史与工作区同时移除，且不得在其余文档中保留指向它的引用

#### Scenario: 提交身份

- **WHEN** 仓库被推送到公开远程
- **THEN** 全部提交的 author 与 committer 邮箱 SHALL 为公开可披露地址（如 GitHub noreply），不得为雇主邮箱或个人邮箱

#### Scenario: 截图与日志

- **WHEN** 仓库包含界面截图、性能报告或日志
- **THEN** 其中 SHALL NOT 出现本机用户名、绝对用户目录、CPU 型号、内存容量或操作系统构建号

#### Scenario: 敏感文件忽略

- **WHEN** 开发者在本机生成环境变量文件、私钥、证书、覆盖率产物或本地代理配置
- **THEN** `.gitignore` SHALL 覆盖这些路径，且 `git status` 不得将其显示为待提交

### Requirement: 开源必备文件

公开仓库 SHALL 提供 `README.md`、`LICENSE`、`SECURITY.md`、`CHANGELOG.md`，并在 `.github/` 下提供 CI 工作流与贡献/缺陷模板。`package.json` SHALL 声明 `license`、`repository`、`homepage`、`bugs` 与 `keywords`。

#### Scenario: 新克隆者上手

- **WHEN** 新用户克隆仓库
- **THEN** `README.md` SHALL 说明项目定位、技术栈、本地运行命令、验证命令与数据存放位置，且不要求任何服务端或账号

#### Scenario: 安全上报

- **WHEN** 用户阅读 `SECURITY.md`
- **THEN** 该文件 SHALL 说明支持的版本、上报渠道与“不收集遥测、无服务端”的安全模型

### Requirement: 文档与构建配置一致

文档中记录的产物名称、版本号与依赖版本 SHALL 与 `electron-builder.yml`、`package.json` 的当前值一致；不一致时 SHALL 标注为历史记录并说明差异原因。

#### Scenario: 产物清单

- **WHEN** 阅读 `docs/artifact-hashes.json` 或交付报告
- **THEN** 产物文件名 SHALL 与 `electron-builder.yml` 的 `artifactName` 匹配，或明确标注为重命名前的历史产物