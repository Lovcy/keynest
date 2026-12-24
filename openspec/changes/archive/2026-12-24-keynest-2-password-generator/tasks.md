# Tasks

## 1. 生成器纯函数（shared）

- [x] 1.1 在 `src/shared/password-generator.ts` 定义字符集常量、`PasswordGeneratorOptions` 与 `generatePassword(options, randomInt)` 纯函数（长度校验、至少一个字符集、排除易混淆字符、每选中字符集至少一个代表、Fisher–Yates 打乱、无模偏采样），验证 `npm run typecheck` 通过
- [x] 1.2 新增 `src/test/unit/shared/password-generator.test.ts`，覆盖默认选项、长度边界（7/8/128/129）、取消全部字符集、单字符集、排除易混淆字符、排除后字符集为空、长度精确、每字符集至少一个代表、打乱后顺序变化、确定性随机源下输出可复现，验证 `npm run test -- src/test/unit/shared/password-generator.test.ts` 通过
- [x] 1.3 在 `src/shared/schemas/vault.ts`（或新增 `src/shared/schemas/generator.ts`）定义生成选项 zod schema（长度 8–128、布尔开关），验证 `npm run typecheck` 通过

## 2. IPC 通道

- [x] 2.1 在 `src/shared/ipc-channels.ts` 新增 `passwordGenerate: 'password:generate'`，在 `src/shared/types/ipc.ts` 新增请求/响应类型并挂到 `WorkbenchApi`，验证 `npm run typecheck` 通过
- [x] 2.2 在 `src/preload/index.ts` 与 `src/preload/index.d.ts` 暴露 `password.generate`，验证 `npm run typecheck` 通过
- [x] 2.3 在 `src/main/ipc/handlers.ts` 新增 generator handler：zod 二次校验、要求解锁态（锁定返回 `E_LOCKED`）、用 `crypto.randomInt` 调用纯函数，并在 `src/main/ipc/index.ts` 注册通道，验证 `npm run typecheck` 通过
- [x] 2.4 在 `src/test/unit/framework/ipc-contract.test.ts` 补充 `password:generate` 契约断言（通道已注册、preload 已暴露、锁定态拒绝），验证该测试文件通过

## 3. 生成器面板组件

- [x] 3.1 新增 `src/renderer/src/components/credentials/PasswordGeneratorPanel.tsx`：长度滑块/输入、四个字符集开关、排除易混淆字符开关、结果明文展示、重新生成、复制、填入；面板关闭清空结果，验证 `npm run typecheck` 通过
- [x] 3.2 在 `src/renderer/src/components/credentials/CredentialFormDrawer.tsx` 的密码/PIN 输入框旁新增「生成」入口并接入面板，「填入」覆盖非空密码框前先 `Modal.confirm` 确认，验证 `npm run typecheck` 通过
- [x] 3.3 新增 `src/test/unit/renderer/PasswordGeneratorPanel.test.tsx`（Testing Library），覆盖默认明文展示、重新生成、复制反馈不含原文、空结果不可复制、填入空框、覆盖前确认取消不改数据、锁定后清空，验证该测试文件通过

## 4. 安全断言与回归

- [x] 4.1 新增或扩展测试断言：生成器不写库（生成后 vault 文件字节不变）、生成结果不进日志（扫描日志中不含生成值）、`Math.random` 未用于生成路径，验证对应测试文件通过
- [x] 4.2 回归 `crypto`/`vault-file`/`session`/`ipc-contract` 测试，验证 `npm run test` 全绿

## 5. 文档与门禁

- [x] 5.1 更新 `docs/ARCHITECTURE.md`（目录树新增 `password-generator.ts` 与生成器面板、IPC 通道清单、运行时链路）与 `TECHNICAL_DESIGN.md`（生成器章节、错误码 `E_LOCKED` 在生成路径的说明），验证 `npm run format:check` 通过
- [x] 5.2 运行 `npm run verify` 全绿并记录结果（typecheck + lint + format + test + openspec validate）

## Workflow follow-up

- 用户确认后使用 `/openspec-archive-change` 归档本变更，并同步主 specs。