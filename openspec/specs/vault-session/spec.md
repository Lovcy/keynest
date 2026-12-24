# vault-session Specification

## Purpose

定义密码库从创建、打开、解锁到锁定与关闭的会话行为与 IPC 契约，保证敏感数据只在解锁期间可用，并在锁定后不可经界面或返回操作恢复。

## Requirements

### Requirement: 创建密码库
系统 SHALL 允许用户填写密码库名称（1–64 字符）、主密码（至少 8 字符）、确认主密码与自动锁定时间（5/15/30 分钟或从不）。主密码两次一致时，系统 SHALL 创建新的 `.vault` 文件并直接进入解锁态；创建失败 SHALL NOT 留下半成品文件或部分会话状态。

#### Scenario: 成功创建并进入解锁态
- **WHEN** 用户填写有效的名称、一致的主密码与自动锁定时间并提交
- **THEN** 系统生成加密密码库文件、返回空 payload，并进入解锁态

#### Scenario: 校验失败不写文件
- **WHEN** 主密码少于 8 字符、两次输入不一致或名称为空
- **THEN** 系统返回 `E_INVALID_INPUT`，不创建文件

#### Scenario: 创建失败的清理
- **WHEN** 文件写入过程中发生错误
- **THEN** 系统清理临时文件，保持欢迎态且不留下不完整密码库

### Requirement: 打开与解锁
系统 SHALL 允许用户通过系统文件对话框选择 `.vault` 文件，先校验容器 Header 并进入锁定态，再要求输入主密码解锁。密码错误 SHALL 保持锁定态并返回统一错误；解锁成功后 SHALL 返回完整 payload 并恢复会话；解锁失败 SHALL NOT 覆盖文件或产生部分数据。解锁时若 payload 版本低于当前目标版本，系统 SHALL 先创建加密备份再自动迁移；迁移失败 SHALL 保持锁定态且不返回部分数据。

#### Scenario: 打开有效文件进入锁定态
- **WHEN** 用户选择结构有效的 `.vault` 文件
- **THEN** 系统读取 Header、记录文件路径与 mtime/size，并进入锁定态

#### Scenario: 正确密码解锁
- **WHEN** 锁定态下用户输入正确主密码
- **THEN** 系统解密 payload、返回完整数据，并将会话置为 unlocked

#### Scenario: 错误密码保持锁定
- **WHEN** 用户输入错误主密码
- **THEN** 系统返回 `E_BAD_PASSWORD_OR_CORRUPT`，会话仍为 locked 且无 payload

#### Scenario: 刷新后恢复会话状态
- **WHEN** 渲染进程重新加载并调用 `vault:get-session`
- **THEN** 系统返回当前状态、文件路径与密码库名称，不返回任何密钥或 payload 明文

#### Scenario: 解锁旧版本自动迁移
- **WHEN** 解锁的 payload 版本低于当前目标版本
- **THEN** 系统先创建加密备份再自动迁移，成功后返回迁移后的 payload 并置为 unlocked

#### Scenario: 迁移失败保持锁定
- **WHEN** 解锁过程中的自动迁移失败
- **THEN** 系统保持锁定态，不返回 payload，原文件不变

### Requirement: 锁定
系统 SHALL 在用户手动锁定或自动锁定触发时立即清除主进程中的 KEK/DEK 与渲染进程的密码库数据，并广播锁定事件。锁定后系统 SHALL 拒绝保存、导出、复制等敏感操作并返回 `E_LOCKED`；界面 SHALL 不再持有可展示的凭据内容。

#### Scenario: 手动锁定清除敏感状态
- **WHEN** 解锁态下用户点击锁定
- **THEN** 主进程清零密钥、渲染进程清空 vaultStore，并显示锁定页

#### Scenario: 锁定后拒绝敏感操作
- **WHEN** 锁定态下调用保存、导出或复制接口
- **THEN** 系统返回 `E_LOCKED`，不执行任何敏感操作

#### Scenario: 锁定前保存握手
- **WHEN** 自动锁定触发且渲染进程存在未保存修改
- **THEN** 系统请求渲染进程立即保存，并最多等待 2 秒后强制锁定

### Requirement: 自动锁定
系统 SHALL 在主进程按配置的空闲时间执行自动锁定（5/15/30 分钟；0 表示从不），渲染进程 SHALL 节流上报用户活动。系统休眠或锁屏 SHALL 立即触发锁定。

#### Scenario: 空闲到期锁定
- **WHEN** 解锁后连续无用户活动达到配置的自动锁定时间
- **THEN** 系统自动锁定并广播 `vault:locked`

#### Scenario: 用户活动推迟锁定
- **WHEN** 用户在达到锁定时间前产生键盘、指针或滚动活动
- **THEN** 系统更新最后活动时间，不提前锁定

#### Scenario: 配置为从不自动锁定
- **WHEN** 密码库设置为从不自动锁定
- **THEN** 系统不因空闲时间触发锁定，但仍允许手动锁定

#### Scenario: 系统休眠或锁屏
- **WHEN** 操作系统进入休眠或锁屏
- **THEN** 系统立即锁定并清除敏感状态

### Requirement: 修改自动锁定时间

系统 SHALL 仅在解锁状态允许修改自动锁定时间，可选值为 5、15、30 分钟或从不。修改 SHALL 随当前密码库保存，并在保存成功后立即按新值重设计时器，无需重新解锁；保存失败 SHALL 保留原定时器与已持久化设置并显示固定错误。

#### Scenario: 修改后立即生效
- **WHEN** 解锁状态下用户把自动锁定从 15 分钟改为 5 分钟
- **THEN** 系统保存设置并立即按 5 分钟空闲时间重新计时

#### Scenario: 选择从不
- **WHEN** 用户把自动锁定设为从不
- **THEN** 系统停止按空闲时间自动锁定，但仍允许手动锁定

#### Scenario: 保存失败保持原设置
- **WHEN** 修改后的密码库保存失败
- **THEN** 系统继续使用修改前的自动锁定时间并显示保存错误

#### Scenario: 锁定状态拒绝修改
- **WHEN** 密码库处于锁定或未解锁状态
- **THEN** 系统不提供可编辑的自动锁定设置，也不接受修改请求

### Requirement: 关闭密码库
用户 SHALL 能关闭当前密码库并返回欢迎页；关闭 SHALL 释放会话与密钥、清除渲染层数据，但 SHALL NOT 删除本地 `.vault` 文件。

#### Scenario: 关闭后回到欢迎页
- **WHEN** 用户选择关闭密码库
- **THEN** 系统清除会话状态与密钥，界面返回欢迎页，文件仍保留在磁盘

### Requirement: IPC 与会话状态
系统 SHALL 通过 `vault:*` 与 `session:touch` 通道提供创建、打开、解锁、保存、锁定与状态查询能力；所有响应 SHALL 使用 `Result<T>`，主进程 SHALL 二次校验入参，错误信息 SHALL NOT 包含主密码、密码、PIN、备注或 payload 片段。会话状态 SHALL 只能是 `boot`、`welcome`、`locked` 或 `unlocked` 之一。

#### Scenario: 非法入参被拒绝
- **WHEN** 渲染进程向 `vault:create` 传入缺失字段或超出长度限制的参数
- **THEN** 主进程返回 `E_INVALID_INPUT`，不创建文件

#### Scenario: 查询会话状态
- **WHEN** 应用启动或页面刷新后调用 `vault:get-session`
- **THEN** 系统返回四态之一及非敏感会话元数据

#### Scenario: 锁定事件通知
- **WHEN** 会话被锁定
- **THEN** 主进程向渲染进程发送 `vault:locked` 事件，载荷不包含任何凭据内容

### Requirement: 修改主密码

系统 SHALL 仅在解锁状态允许修改主密码。用户 SHALL 输入旧密码、新密码（至少 8 字符）与确认；旧密码错误 SHALL 返回 `E_BAD_PASSWORD_OR_CORRUPT` 且会话保持解锁、文件不变；新密码不合法或两次不一致 SHALL 返回 `E_INVALID_INPUT`。修改成功后系统 SHALL 在短暂成功提示后锁定当前会话并返回锁定页，锁定页 SHALL 提示“主密码已修改，请使用新主密码解锁”；锁定后仅新密码可解锁。

#### Scenario: 成功修改主密码
- **WHEN** 解锁状态下用户输入正确旧密码与合法的两次新密码
- **THEN** 系统完成密钥轮换与文件重写，显示“主密码已更新”，随后锁定会话并回到锁定页，提示使用新主密码解锁

#### Scenario: 旧密码错误
- **WHEN** 用户输入的旧密码无法解包当前 DEK
- **THEN** 系统返回 `E_BAD_PASSWORD_OR_CORRUPT`，会话仍为解锁，文件与密钥状态不变

#### Scenario: 新密码不合法
- **WHEN** 新密码少于 8 字符或两次输入不一致
- **THEN** 系统返回 `E_INVALID_INPUT`，不创建备份、不写文件

#### Scenario: 锁定状态拒绝改密
- **WHEN** 密码库处于锁定或未解锁状态时调用修改主密码
- **THEN** 系统返回 `E_LOCKED`，不读取或写入任何密码库内容

#### Scenario: 密码输入遮挡
- **WHEN** 用户打开修改主密码表单
- **THEN** 旧密码、新密码与确认输入框默认遮挡显示

#### Scenario: 修改后旧密码失效
- **WHEN** 修改成功且会话已锁定后使用旧密码解锁
- **THEN** 系统返回 `E_BAD_PASSWORD_OR_CORRUPT` 并保持锁定；使用新密码可成功解锁
