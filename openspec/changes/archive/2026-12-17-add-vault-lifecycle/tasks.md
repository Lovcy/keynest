# Tasks

## 1. 共享契约与校验

- [x] 1.1 实现 `src/shared/canonical-json.ts` 的稳定序列化（递归键排序、拒绝 undefined/非有限数），并通过单元测试覆盖对象、数组、嵌套与非法值
- [x] 1.2 实现 `src/shared/schemas/vault.ts` 的 create/open/unlock/save zod schema（名称 1–64、主密码 ≥8、自动锁定枚举、payload 基本结构），并通过单元测试验证合法与非法输入
- [x] 1.3 运行 `npm run typecheck`，确认共享契约无类型错误

## 2. 加密与容器

- [x] 2.1 实现 `crypto.ts` 的 scrypt KEK 派生、随机 DEK/salt/nonce、AES-256-GCM 包裹与解包，并通过单元测试验证参数、长度与错误密码行为
- [x] 2.2 实现 payload 的 canonical JSON → gzip → AES-256-GCM 加解密与 AAD 构造，并通过往返测试验证数据一致性
- [x] 2.3 实现 `.vault` 容器的序列化与解析（Magic、版本、Header 长度、Header JSON、payload 密文），并通过字节布局测试验证偏移与长度
- [x] 2.4 添加篡改测试：修改 payload 字节、Header KDF 参数或 `wrappedDek` 后解密必须失败，并通过 `npm run test` 验证

## 3. 文件服务

- [x] 3.1 实现 `vault-file.ts` 的创建与 Header 读取（版本、大小、Header 上限校验），并验证合法文件进入锁定态数据、非法文件返回设计错误码
- [x] 3.2 实现原子写入（同目录临时文件 → fsync → rename）与失败清理，并通过单元测试验证原文件不被破坏
- [x] 3.3 实现打开时 mtime/size 基线与保存前外部修改检测，并验证外部修改返回 `E_FILE_MODIFIED`
- [x] 3.4 实现 `paths.ts` 的对话框路径授权集合与校验，并验证任意构造路径被拒绝

## 4. 会话服务

- [x] 4.1 实现 `SessionService` 的 boot/welcome/locked/unlocked 状态机与创建、打开、解锁、保存、关闭流程，并通过会话单元测试验证状态与 payload
- [x] 4.2 实现锁定清理：`dek.fill(0)`、清空 payload、广播 `vault:locked`，并验证锁定后保存/导出返回 `E_LOCKED`
- [x] 4.3 实现自动锁定计时、`session:touch` 节流与锁定前 2 秒保存握手，并用 Vitest fake timers 验证空闲、活动与超时路径
- [x] 4.4 接入 `powerMonitor` 的 `suspend` / `lock-screen` 立即锁定，并用可注入触发器验证锁定被调用

## 5. IPC 与 preload

- [x] 5.1 在 `src/main/ipc/index.ts` 注册对话框、`vault:*` 与 `session:touch` handler，所有入参经 zod 校验、响应使用 `Result<T>`，并通过 handler 单元测试验证错误码
- [x] 5.2 接入 `vault:locked`、`vault:lock-pending`、`vault:save-error` 事件广播与 preload 订阅，并验证渲染进程能收到事件
- [x] 5.3 验证未授权路径、缺失字段、错误密码与重复锁定均返回设计错误码且不写盘

## 6. 渲染界面

- [x] 6.1 扩展 session/vault store 与事件订阅，实现启动 bootstrap、会话恢复与锁定清理，并验证锁定后 store 无 payload
- [x] 6.2 实现欢迎、创建、打开/解锁、锁定、空工作台页面并接入真实 `window.workbench` API，通过 `npm run build` 验证类型与打包
- [x] 6.3 实现活动上报 hook（5 秒节流）与锁定前保存握手，并通过组件测试与 `npm run dev` 启动冒烟验证创建→锁定→解锁路径
- [x] 6.4 检查所有错误提示只使用固定文案、密码输入框默认遮挡且不回填，并通过代码检索确认无敏感字段写入日志/Toast

## 7. 集成与验证

- [x] 7.1 编写集成测试：创建 → 保存 → 关闭 → 重新打开 → 解锁 → 数据一致 → 锁定 → 敏感操作被拒
- [x] 7.2 编写安全测试：扫描生成的 `.vault`、临时文件与日志，确认不含主密码、密码、PIN 或备注明文
- [x] 7.3 运行 `npm run verify`，确认 typecheck、lint、格式、单元/集成测试与 OpenSpec 校验全部通过
- [x] 7.4 更新 `docs/ARCHITECTURE.md` 的“当前骨架边界”为已实现范围，并核对与规格一致
- [x] 7.5 运行 `npm run build`，确认主进程、preload 与渲染层产物均成功生成

## Workflow follow-up

- 在用户确认实现结果后，使用 OpenSpec 归档变更。
- 归档后运行 `openspec validate --all --strict` 验证主 specs。
