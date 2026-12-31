# app-theme Specification

## Purpose

定义应用主题（浅色 / 深色 / 跟随系统）的取值、解析与生效范围，让用户的选择同时作用于应用界面与原生窗口界面，并保证跟随系统时无需重启、对比度达到可读标准。

## Requirements

### Requirement: 主题模式与默认值

系统 SHALL 支持 `light`、`dark`、`system` 三种主题模式，并把用户选择持久化到 `settings.json` 的 `theme` 字段。首次运行或字段缺失时默认 `system`。写入 SHALL NOT 包含任何凭据或密钥材料。

#### Scenario: 首次运行默认跟随系统
- **WHEN** 应用启动且 `settings.json` 不存在或没有 `theme` 字段
- **THEN** 系统按 `system` 解析主题，且不写入任何敏感字段

#### Scenario: 保存深色选择
- **WHEN** 用户把主题切换为 `dark` 后重新启动应用
- **THEN** 应用启动即为深色界面，`settings.json` 中的 `theme` 为 `dark`

#### Scenario: 旧版本设置可用
- **WHEN** 升级前的 `settings.json` 中 `theme` 为 `light` 或 `system`
- **THEN** 系统按原值加载，不触发设置重置或迁移错误

### Requirement: 主题设置容错

系统 SHALL 对 `theme` 逐字段校验；取值不是 `light`、`dark`、`system` 之一时 SHALL 只把该字段回退为 `system`，其余设置保持不变，且 SHALL NOT 阻止应用启动。

#### Scenario: 未知主题值
- **WHEN** `settings.json` 中 `theme` 为 `auto` 或其他未知字符串
- **THEN** 系统按 `system` 使用主题，其他设置项按原值加载

#### Scenario: 主题字段类型错误
- **WHEN** `settings.json` 中 `theme` 为数字、布尔值或 `null`
- **THEN** 系统只回退该字段为 `system`，不把整个设置文件判定为损坏

### Requirement: 生效主题解析

系统 SHALL 把用户偏好与生效主题区分开：用户偏好原样保存为 `light` / `dark` / `system`；生效主题只能是 `light` 或 `dark`，其中 `system` 取当前操作系统主题。文档根节点 SHALL 同时暴露偏好与生效主题，界面样式与组件主题只依据生效主题选择。

#### Scenario: 强制浅色与深色
- **WHEN** 用户选择 `light` 或 `dark`
- **THEN** 无论操作系统处于何种主题，应用界面都使用对应主题，系统主题后续变化不改变应用外观

#### Scenario: 偏好为跟随系统
- **WHEN** 用户选择 `system` 且操作系统处于深色
- **THEN** 应用界面使用深色主题，同时保留偏好 `system` 供后续重新解析

### Requirement: 跟随系统实时生效

当偏好为 `system` 时，系统 SHALL 在操作系统主题变化后立即重新解析并更新界面，无需重启应用、无需用户重新操作设置页。

#### Scenario: 运行中切换系统主题
- **WHEN** 偏好为 `system` 且用户在系统设置中切换深浅色
- **THEN** 应用界面在无需重启的情况下切换为对应主题，且偏好仍保持 `system`

#### Scenario: 显式主题不受系统切换影响
- **WHEN** 偏好为 `dark` 且操作系统从深色切到浅色
- **THEN** 应用界面保持深色

### Requirement: 深色界面覆盖全部页面

深色生效时，系统 SHALL 让所有页面与覆盖层（欢迎、创建/打开密码库、密码库外壳、凭据详情、设置、导入导出弹窗、消息提示、锁定页）使用同一套深色配色；浅色主题下的外观 SHALL 保持与之前一致。界面 SHALL NOT 因主题不同而改变凭据展示规则或密码明文策略。

#### Scenario: 切换后全页面一致
- **WHEN** 用户应用深色主题并依次打开密码库首页、凭据详情、设置页与导入导出弹窗
- **THEN** 这些页面与弹窗均使用深色配色，不出现浅色底块或白色闪屏区域

#### Scenario: 浅色保持原样
- **WHEN** 用户选择浅色主题
- **THEN** 页面配色与引入深色之前一致

#### Scenario: 主题不影响秘密展示
- **WHEN** 用户在深色主题下打开凭据详情
- **THEN** 密码与 PIN 的显示规则与浅色主题相同，不因主题变化而额外遮挡或额外暴露

### Requirement: 深色对比度

深色主题下，正文与次要文字相对其背景的对比度 SHALL 不低于 4.5:1，品牌色与成功、警告、错误、信息四类语义色相对其底色 SHALL 不低于 4.5:1；该指标 SHALL 由自动化测试校验。

#### Scenario: 文本对比度达标
- **WHEN** 执行主题 token 测试
- **THEN** 正文、次要文字与背景的组合对比度均 ≥ 4.5:1

#### Scenario: 语义色对比度达标
- **WHEN** 执行主题 token 测试
- **THEN** 成功、警告、错误、信息色与各自浅底色组合的对比度均 ≥ 4.5:1

### Requirement: 原生界面跟随主题

系统 SHALL 让原生界面（窗口背景、原生菜单与系统对话框）与生效主题一致：启动时按已保存主题应用，运行中修改主题后立即应用；窗口背景色 SHALL 与生效主题的页面底色一致，避免启动时出现白色闪帧。

#### Scenario: 深色启动
- **WHEN** 用户以 `dark` 偏好启动应用
- **THEN** 窗口背景与原生菜单为深色，界面首帧即为深色

#### Scenario: 运行中切换
- **WHEN** 用户在设置页把主题从浅色改为深色
- **THEN** 原生窗口与菜单随即变为深色，无需重启

#### Scenario: 跟随系统时同步
- **WHEN** 偏好为 `system` 且操作系统主题变化
- **THEN** 原生窗口与菜单随之切换，与界面保持一致

### Requirement: 主题切换不改变会话与数据

系统 SHALL 让主题切换只影响外观：切换主题 SHALL NOT 锁定密码库、关闭窗口、中断自动锁定计时或修改密码库文件；未保存的编辑 SHALL 保留。

#### Scenario: 解锁中切换主题
- **WHEN** 用户在密码库解锁状态下切换主题
- **THEN** 会话仍保持解锁，未保存的表单编辑内容不丢失

#### Scenario: 不触碰密码库文件
- **WHEN** 用户切换主题
- **THEN** 密码库文件内容与修改时间均不变
