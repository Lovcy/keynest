# Tasks

## 1. 共享合并与校验规则

- [x] 1.1 在 `src/shared/url.ts` 或 `src/shared/merge.ts` 实现 `canonicalUrlKey`（端口、路径、query、`www.` 边界）与账号规范化键；用单元测试覆盖同站不同协议大小写、`www` 合并、同域不同路径不合并、空值与非法网址。
- [x] 1.2 实现 `detectImportConflicts`、`applyOverwrite` 与 `mergePayload`（分类/标签名称复用、图片哈希复用、ID 重映射、`（导入）` 后缀、默认项唯一性）；用单元测试覆盖三种站点/账号策略、批量计划、无冲突合并与覆盖保留 ID/创建时间/设置。
- [x] 1.3 新增 `src/shared/schemas/transfer.ts` 的导出、解密导入与改密入参校验，扩展 `ExportVaultInput.passwordMode` 与 `dialog:pick-export-path` 通道；用 schema 与 IPC 契约测试验证空值、密码长度、非法模式与通道唯一性。

## 2. 主进程导出、导入、改密与备份服务

- [x] 2.1 实现 `exportVaultFile`：解锁校验、目标路径授权与冲突检查、自定义/主密码模式、新 DEK 与 salt 导出、原子写入；用测试覆盖成功往返打开、密码过短、目标等于当前文件、锁定与写入失败。
- [x] 2.2 实现 `decryptImportFile`：授权路径读取、容器解密、payload 完整性校验、统计与导入 DEK 清零；用测试覆盖成功统计、错误密码、损坏文件、版本过高、未授权路径与图片校验失败。
- [x] 2.3 实现改密服务：旧密码验证、DEK 比较、新 salt/KEK 重写、当前会话保持解锁；用测试覆盖成功后旧密码失效/新密码可解锁、旧密码错误、新密码非法、写入失败保留原文件。
- [x] 2.4 实现 `backups.ts`：`pre-import`/`pre-rekey` 备份与最近 3 份保留、`.bak` 24 小时刷新与每会话一次；用测试覆盖创建、保留上限、备份失败与 `.bak` 不自动恢复。

## 3. IPC 与主进程集成

- [x] 3.1 注册 `dialog:pick-import-file`、`dialog:pick-export-path`、`vault:export`、`vault:decrypt-import`、`vault:create-safety-backup` 与 `vault:change-password` handler；用 handler 测试验证 `E_LOCKED`、`E_INVALID_INPUT`、`E_INVALID_URL`/路径拒绝、`E_IMPORT_SAME_VAULT` 与成功返回。
- [x] 3.2 在会话解锁成功时刷新 `.bak`、改密前触发 `pre-rekey`、导入前通过安全备份 handler 创建 `pre-import`；用会话与 IPC 集成测试验证备份时序、失败中止与锁定拒绝。
- [x] 3.3 同步 preload、IPC 类型与 5 处契约（含 `dialog:pick-export-path`），并更新 `preload` 契约测试验证新通道与事件仍不暴露 Node/ipcRenderer。

## 4. 渲染进程导入导出

- [x] 4.1 新增 `TransferDialog` 导出流程：安全提示、保存位置、密码方式与密码输入、成功/失败反馈与 `lastExportedAt` 更新；用组件测试验证自定义/主密码分支、密码过短、取消与失败不更新导出时间。
- [x] 4.2 新增导入流程：选择文件、输入密码、覆盖/合并策略、同源备份阻断、冲突列表与三种批量/逐项选择、导入结果统计；用组件测试验证覆盖名称选择、合并冲突策略、同源阻断与统计不含秘密。
- [x] 4.3 在首页标题区增加“导入 / 导出”入口，并在设置页增加导入导出入口；用组件测试验证锁定态无入口、点击打开对话框且不导航。

## 5. 设置页与修改主密码

- [x] 5.1 将设置页从占位改为最小“密码库安全”页面：返回按钮、修改主密码表单（旧/新/确认默认遮挡）与导入导出入口；用组件测试验证字段遮挡、旧密码错误提示、成功提示、失败不改变 payload 与锁定态拒绝。

## 6. 文档与集成验证

- [x] 6.1 更新 `docs/ARCHITECTURE.md` 的导出/导入/合并、备份点、改密与会话边界，并核对描述与代码一致。
- [x] 6.2 运行 `npm run dev` 实际走查：加密导出并用“打开密码库”验证、覆盖导入、合并冲突三种策略、导入前备份、改密后旧密码失效、`.bak` 生成与锁定后入口禁用，记录真实结果。
- [x] 6.3 运行 `npm run verify`（typecheck、lint、format:check、test、openspec validate），记录测试文件与用例数量。

## Workflow follow-up

- 完成实现与验证后，按项目流程同步主 specs 并归档本变更。
