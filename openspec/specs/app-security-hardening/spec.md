# app-security-hardening Specification

## Purpose

定义应用在生产运行时的 Electron 安全边界，确保渲染进程无法获得 Node 能力、远程内容、额外窗口或未授权权限，并在打包环境中关闭开发入口、拒绝缺失 CSP 的页面加载。

## Requirements

### Requirement: 渲染窗口安全基线

系统 SHALL 让所有应用窗口继承统一安全配置：`contextIsolation` 与 `sandbox` 开启、`nodeIntegration` 与 `nodeIntegrationInWorker` 关闭、`webSecurity` 开启、`allowRunningInsecureContent` 关闭；渲染进程 SHALL 只能通过 preload 暴露的窄接口访问系统能力。

#### Scenario: 创建主窗口
- **WHEN** 应用创建主窗口
- **THEN** 窗口使用统一安全配置，页面中不存在 `require`、`process` 或 Node 文件系统能力

#### Scenario: 后续新增窗口
- **WHEN** 应用后续创建其他窗口
- **THEN** 新窗口同样继承安全配置，不允许单独放宽

### Requirement: 导航与窗口拦截

系统 SHALL 阻止渲染页面发起任何页面导航、重定向、新窗口或 webview 挂载；外部链接 SHALL NOT 在应用内打开，也不 SHALL 因拦截而自动跳转到外部浏览器。

#### Scenario: 页面内导航
- **WHEN** 页面尝试通过链接或脚本导航到其他地址
- **THEN** 系统阻止导航，当前页面保持不变

#### Scenario: 新窗口与 webview
- **WHEN** 页面尝试 `window.open`、创建新窗口或挂载 `<webview>`
- **THEN** 系统拒绝该请求，不创建窗口或 webview

### Requirement: 权限请求拒绝

系统 SHALL 拒绝渲染进程发起的所有权限请求与权限查询，包括摄像头、麦克风、通知、地理位置、剪贴板读取等；应用 SHALL NOT 申请或提示授予系统权限。

#### Scenario: 权限请求
- **WHEN** 渲染进程请求任一系统权限
- **THEN** 系统直接拒绝，不显示系统授权弹窗

#### Scenario: 权限查询
- **WHEN** 页面查询某项权限状态
- **THEN** 系统返回未授权

### Requirement: 生产开发入口限制

打包后的应用 SHALL 关闭 DevTools，SHALL NOT 提供打开 DevTools、重新加载或开发者工具的菜单项与快捷键；开发模式下 SHALL 保留调试能力以便本地开发。

#### Scenario: 打包环境
- **WHEN** 应用以打包产物运行
- **THEN** DevTools 不可打开，应用菜单中不存在 DevTools 或重新加载入口

#### Scenario: 开发环境
- **WHEN** 应用以开发模式运行
- **THEN** 开发者仍可使用调试能力

### Requirement: CSP 加载前校验

打包环境下，系统 SHALL 在加载渲染页面前校验页面包含约定的内容安全策略，至少限制脚本仅来自自身、禁止内联脚本与 `eval`、`connect-src 'none'`、`object-src 'none'`。缺失或不符合约定时 SHALL 拒绝加载该页面并显示固定错误，SHALL NOT 降级为无 CSP 运行。

#### Scenario: 合法页面加载
- **WHEN** 渲染页面包含约定的 CSP
- **THEN** 系统正常加载页面

#### Scenario: 缺失或非法 CSP
- **WHEN** 渲染页面缺少 CSP 或包含未允许的远程/内联脚本来源
- **THEN** 系统拒绝加载页面，不显示业务界面，并记录固定错误事件

### Requirement: 单实例运行

系统 SHALL 只允许一个应用实例运行；再次启动时 SHALL 聚焦已有窗口，SHALL NOT 创建第二个主窗口或第二个会话。

#### Scenario: 重复启动
- **WHEN** 应用已在运行时用户再次启动
- **THEN** 已有窗口被恢复并聚焦，新实例退出

#### Scenario: 窗口最小化时重复启动
- **WHEN** 已有窗口处于最小化状态时用户再次启动
- **THEN** 系统恢复并聚焦该窗口
