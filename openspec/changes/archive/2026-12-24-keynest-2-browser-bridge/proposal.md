# Proposal

## Why

用户需要在浏览器登录页主动填充凭据，但仓库中不存在任何浏览器桥接能力：没有 Native Messaging host、没有消息协议、没有域名匹配、没有 manifest 注册。阶段 4 先建立桌面侧的 host 与只读协议，为阶段 5 的 Chrome/Edge 扩展提供稳定契约；扩展本体与端到端 headed browser 验收留到阶段 5。

## What Changes

- 新增 Native Messaging host 可执行入口：由浏览器启动，通过 stdin/stdout 收发 4 字节长度前缀 + JSON 消息
- 新增 host ↔ 运行中主实例的本地命名管道通道（Windows `\\.\pipe\keynest-*`），只做本机 IPC，不监听 TCP、不发起网络请求
- 新增协议 schema 与编解码：`PING`、`GET_VAULT_STATUS`、`GET_MATCHES`、`GET_FILL_DATA`，`protocolVersion = 1`
- 新增来源白名单校验：manifest `allowed_origins` 只允许正式扩展 ID，不使用通配符；host 侧对未知来源返回固定错误
- 新增站点匹配纯函数：scheme 相等 + hostname 精确匹配 + 有效端口相等，IDN 先转 ASCII 再比较
- 新增 Windows manifest 注册与卸载：Chrome 与 Edge 的 `NativeMessagingHosts` 注册表项；卸载只清理注册信息，不删除 vault
- 新增桥接安全边界：锁定、关闭或未解锁时拒绝取数；消息大小、速率与超时限制；日志只记录事件类型与错误码
- 新增 host 进程生命周期：主程序未运行、管道断开、超时或崩溃时返回固定错误，不影响桌面密码管理核心功能

## Capabilities

### New Capabilities

- `browser-bridge`: Native Messaging host 进程、消息协议、来源白名单、消息校验、只读查询与锁定门禁
- `site-matching`: 站点来源解析与凭据网址匹配规则（scheme、hostname、端口、IDN）

### Modified Capabilities

无。桥接是纯新增链路，不改变既有 vault、会话、设置或 IPC 需求。

## Impact

- 新增 `src/main/native-host/`：host 入口、stdio 编解码、命名管道客户端
- 新增 `src/main/services/browser-bridge.ts`：协议分发、来源校验、限流与超时、锁定门禁
- 新增 `src/shared/site-matching.ts`、`src/shared/schemas/bridge.ts`、`src/shared/types/bridge.ts`
- 修改 `src/main/index.ts`：启动时创建命名管道服务端，退出时关闭并清理
- 修改打包与安装：投放 host 可执行文件、注册/卸载 Native Messaging manifest
- 新增测试：协议编解码、来源校验、站点匹配、限流与超时、host stdio 集成
- 不改变 KDF、AEAD、密钥层级、AAD、nonce 规则与容器格式；不新增第三方依赖