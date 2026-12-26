# extension-distribution Specification

## Purpose

定义钥匣浏览器扩展随安装包与便携版分发的位置、构建顺序，以及桌面应用内帮助用户完成 Chrome/Edge 安装的引导行为，让只安装安装包的用户也能获得手动填充能力。

## Requirements

### Requirement: 扩展随安装产物分发

安装包与便携版 SHALL 在 `<安装目录>/resources/extension` 携带可直接加载的扩展目录，目录中 SHALL 包含 `manifest.json`、`popup.html`、`popup.js` 与 `content.js`。发行打包命令 SHALL 在打包前构建扩展，SHALL NOT 依赖开发者手动执行扩展构建。

#### Scenario: 安装包包含扩展

- **WHEN** 用户安装 NSIS 安装包
- **THEN** 安装目录下存在 `resources/extension/manifest.json`，且该目录可被 Chrome 作为已解压扩展加载

#### Scenario: 便携版包含扩展

- **WHEN** 用户运行 Portable 产物
- **THEN** 可执行文件旁的 `resources/extension/` 中存在同一份扩展目录

#### Scenario: 打包前自动构建扩展

- **WHEN** 开发者执行发行打包命令
- **THEN** 扩展在打包前完成构建，产物被复制进安装目录，无需单独构建扩展

#### Scenario: 扩展缺失时不影响核心功能

- **WHEN** 扩展目录不存在或读取失败
- **THEN** 桌面密码管理功能仍可正常使用，应用不崩溃

### Requirement: 扩展信息查询接口

系统 SHALL 提供一个只读接口，返回扩展目录、目录是否可用、固定扩展 ID，以及 Chrome 与 Edge 的 Native Messaging host 注册状态。该接口 SHALL NOT 返回任何凭据、密码、备注或密码库内容。

#### Scenario: 返回扩展信息

- **WHEN** 渲染进程请求扩展信息
- **THEN** 返回扩展目录、是否可用、固定扩展 ID 与 Chrome/Edge 的 host 注册状态

#### Scenario: 目录不可用

- **WHEN** 扩展目录不存在
- **THEN** 接口返回不可用状态与目录路径，不抛出未处理异常

#### Scenario: 不泄露凭据

- **WHEN** 检查接口返回内容
- **THEN** 不包含凭据名称、用户名、密码、PIN、卡号或备注

### Requirement: 打开扩展目录

系统 SHALL 提供一个不提供入参的接口，在资源管理器中定位随应用分发的扩展目录。该接口 SHALL NOT 接受渲染进程构造的任意路径。

#### Scenario: 定位扩展目录

- **WHEN** 用户在设置页点击「打开扩展目录」且扩展目录可用
- **THEN** 系统资源管理器打开该目录并选中 `manifest.json`

#### Scenario: 目录不可用时不接受路径

- **WHEN** 扩展目录不可用，或调用方传入任意路径
- **THEN** 接口拒绝执行并返回固定错误，不打开渲染进程指定的路径

### Requirement: 设置页安装引导

设置页 SHALL 提供「浏览器扩展」入口，展示扩展目录与可用状态、复制路径与打开目录操作，以及 Chrome 与 Edge 的安装步骤。引导 SHALL 说明应用需保持运行且密码库已解锁、扩展 ID 固定且不得修改 `manifest.json` 的 `key`、扩展不会自动填充或提交表单。

#### Scenario: 展示安装步骤

- **WHEN** 用户打开「浏览器扩展」卡片
- **THEN** 可见扩展目录、可用状态，以及 Chrome 与 Edge 各自的安装步骤

#### Scenario: 扩展目录不可用

- **WHEN** 扩展目录不可用
- **THEN** 卡片显示明确的缺失提示与重新安装或重新构建的指引，不显示空路径

#### Scenario: 复制扩展路径

- **WHEN** 用户点击复制路径
- **THEN** 扩展目录路径写入剪贴板，并按剪贴板安全设置处理

### Requirement: 桥接注册状态可见

设置页 SHALL 展示 Chrome 与 Edge 的 Native Messaging host 注册状态。注册失败 SHALL NOT 阻断桌面密码管理功能，且 SHALL 在界面上以固定文案提示用户重新安装或重启应用。

#### Scenario: 已注册

- **WHEN** Chrome 的 host 注册表项存在
- **THEN** 卡片显示 Chrome 已注册

#### Scenario: 未注册

- **WHEN** 注册表项缺失或查询失败
- **THEN** 卡片显示未注册，并提示重新启动应用或重新安装

### Requirement: 分发不改变扩展安全边界

扩展随安装包分发 SHALL NOT 改变扩展的权限集合、固定扩展 ID、桥接协议版本或填充行为。扩展 SHALL 仍然只在用户点击「填充」后注入脚本，SHALL NOT 自动填充或提交表单。

#### Scenario: 权限不变

- **WHEN** 检查随安装包分发的扩展 manifest
- **THEN** 权限仍为 `nativeMessaging` 与 `scripting`，主机权限仍为 `http://*/*` 与 `https://*/*`

#### Scenario: 扩展 ID 不变

- **WHEN** 加载随安装包分发的扩展
- **THEN** 扩展 ID 与 `BRIDGE_ALLOWED_ORIGINS` 中的条目一致