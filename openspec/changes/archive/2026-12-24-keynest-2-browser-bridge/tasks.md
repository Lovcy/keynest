# Tasks

## 1. 站点匹配纯函数

- [x] 1.1 新增 `src/shared/site-matching.ts`：`parseOrigin`、`normalizeHostname`、`isSiteMatch`、`matchCredentials`（scheme 相等 + hostname 精确 + 有效端口相等，IDN 由全局 `URL` 转 ASCII，不使用 `endsWith`），验证 `npm run typecheck` 通过
- [x] 1.2 新增 `src/test/unit/shared/site-matching.test.ts`：覆盖子域、后缀/前缀混淆、IDN 同形异义字、端口差异、默认端口等价、scheme 不同、空网址、排序稳定性与不修改输入，验证该测试文件通过

## 2. 协议类型、错误码与帧编解码

- [x] 2.1 在 `src/shared/error-codes.ts` 新增桥接错误码与固定中文文案（`E_PROTOCOL_VERSION`、`E_UNKNOWN_TYPE`、`E_INVALID_MESSAGE`、`E_MESSAGE_TOO_LARGE`、`E_RATE_LIMITED`、`E_TIMEOUT`、`E_LOCKED`、`E_NOT_FOUND`、`E_APP_NOT_RUNNING`），验证 `src/test/unit/framework/error-codes.test.ts` 通过
- [x] 2.2 新增 `src/shared/types/bridge.ts` 与 `src/shared/schemas/bridge.ts`：请求/响应信封、`PING`/`GET_VAULT_STATUS`/`GET_MATCHES`/`GET_FILL_DATA` 的 payload schema、`protocolVersion = 1`，验证 `npm run typecheck` 通过
- [x] 2.3 新增 `src/shared/bridge-protocol.ts`：4 字节大端长度前缀 + UTF-8 JSON 的帧编解码、单帧上限 64 KiB、非法帧返回固定错误，验证 `src/test/unit/shared/bridge-protocol.test.ts` 通过

## 3. 主实例侧桥接服务

- [x] 3.1 新增 `src/main/services/bridge-server.ts`：创建 `\\.\pipe\keynest-<randomUUID>` 命名管道服务端、写入 `<userData>/bridge.json`（`{ pipeName, protocolVersion, pid }`）、关闭时删除文件，验证 `src/test/unit/main/bridge-server.test.ts` 通过
- [x] 3.2 新增 `src/main/services/browser-bridge.ts`：信封/版本/类型校验、每秒 30 条限流、`GET_MATCHES`/`GET_FILL_DATA` 的锁定门禁与最小返回字段（来源白名单由 manifest 校验，5 秒超时由 host 侧等待，见 4.1 与 5.1），验证 `src/test/unit/main/browser-bridge.test.ts` 通过
- [x] 3.3 在 `src/main/index.ts` 启动时创建桥接服务、退出时关闭（启动失败不影响主程序），验证 `npm run typecheck` 与 `bridge-server.test.ts`、`browser-bridge.test.ts` 通过

## 4. host 进程入口

- [x] 4.1 新增 `src/main/native-host/index.ts`：stdio 管道判定（`fstatSync(0/1).isFIFO()`）、跳过单实例锁与窗口创建、读取 `bridge.json`、连接命名管道、转发消息、stdin 结束即退出，验证 `npm run typecheck` 通过
- [x] 4.2 新增 `src/test/unit/main/native-host.test.ts`：spawn host 入口并覆盖 `PING`、`GET_VAULT_STATUS`、`GET_MATCHES`、`GET_FILL_DATA`、锁定拒绝、主程序未运行、非法 JSON、超大消息、限流与超时，验证该测试文件通过

## 5. manifest 生成与注册

- [x] 5.1 新增 `src/main/services/native-manifest.ts`：生成 manifest JSON、校验 `allowed_origins`（拒绝 `*` 与非扩展 ID）、注册与卸载 Chrome 与 Edge 的 `NativeMessagingHosts` 注册表项，验证 `src/test/unit/main/native-manifest.test.ts` 通过
- [x] 5.2 在 `src/shared/constants.ts` 新增 `BRIDGE_ALLOWED_ORIGINS`（阶段 4 为空数组）、manifest 名称与协议版本常量，验证 `npm run typecheck` 通过

## 6. 打包与安装集成

- [x] 6.1 修改 `electron-builder.yml` 与安装/卸载脚本：安装时生成 manifest 并写注册表，卸载时只删注册表项、保留 vault，验证 `npm run dist` 成功且安装目录存在 manifest、注册表项指向正确
- [x] 6.2 新增 `docs/BROWSER_BRIDGE.md`：host 启动判定、`bridge.json` 与管道名、手动 stdio 联调方法、阶段 5 扩展 ID 配置位置，验证文档中的命令可执行

## 7. 安全断言与回归

- [x] 7.1 新增 `src/test/unit/main/bridge-safety.test.ts`：桥接与 host 源码不含 `fetch`/`XMLHttpRequest`/`WebSocket`/`localStorage`/`indexedDB`/`console.*`，且不记录 `origin`/凭据字段，验证该测试文件通过
- [x] 7.2 回归 `session`/`vault-file`/`crypto`/`transfer`/`vault-migration` 测试，验证 `npm run test` 全绿

## 8. 文档与门禁

- [x] 8.1 更新 `docs/ARCHITECTURE.md`（目录树、桥接链路、本机 IPC 契约）与 `TECHNICAL_DESIGN.md`（新增「浏览器桥接」章节：host 模式、命名管道、协议、匹配规则、白名单、注册卸载），验证 `npm run format:check` 通过
- [x] 8.2 运行 `npm run verify` 全绿并记录结果，验证 typecheck + lint + format + test + openspec validate 全部通过

## Workflow follow-up

- 用户确认后使用 `/openspec-archive-change` 归档本变更，并同步主 specs。