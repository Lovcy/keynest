# Tasks

## 1. 共享层

- [x] 1.1 `BRIDGE_PROTOCOL_VERSION` 从 1 升到 2
- [x] 1.2 新增 `BRIDGE_MATCH_ITEMS_LIMIT = 10`
- [x] 1.3 `BridgeMatchItem` 与 `BridgeMatch.items`
- [x] 1.4 `getFillDataPayloadSchema` 与 `GetFillDataPayload` 新增必填 `origin`

## 2. 主进程

- [x] 2.1 `toBridgeMatch` 输出账号项摘要（默认项在前，截断到上限）
- [x] 2.2 `handleGetFillData` 用 `isSiteMatch` 复核 origin，不匹配返回 `E_INVALID_MESSAGE` 且不返回字段
- [x] 2.3 单元测试：匹配 origin、不匹配、仿冒域名、缺 origin、锁定态、未知凭据

## 3. 扩展 service worker

- [x] 3.1 新增 `extension/lib/register-content-script.ts`，注册幂等且 `allFrames: false`
- [x] 3.2 新增 `extension/lib/bridge-router.ts`，解析并转发内联消息
- [x] 3.3 新增 `extension/background.ts`，装配注册与消息中转
- [x] 3.4 `manifest.json` 新增 `background`，权限不变
- [x] 3.5 新增 `vite.extension-background.config.ts` 并接入 `build:extension`

## 4. 浮层

- [x] 4.1 新增 `extension/lib/inline-prompt.ts`：状态机、渲染、样式隔离
- [x] 4.2 候选拍平与多账号逐行展示
- [x] 4.3 点击外部与 Esc 收起

## 5. 聚焦触发与填充

- [x] 5.1 `attachInlineFillTrigger`：只在密码框聚焦时查询，同元素去重
- [x] 5.2 点击候选后请求填充并写入输入框，不提交表单
- [x] 5.3 锁定态显示解锁引导；宿主未运行静默隐藏
- [x] 5.4 挂载幂等，popup 注入与常驻脚本不重复挂载
- [x] 5.5 popup 路径补传 `origin`

## 6. 验证

- [x] 6.1 扩展单元测试：注册、路由、浮层、聚焦触发
- [x] 6.2 扩展 E2E：聚焦出现入口、点选填充、不提交表单、无匹配不出现
- [x] 6.3 `npm run verify` 全绿
- [x] 6.4 `npm run test:e2e` 与 `npm run test:e2e:extension` 全绿
- [ ] 6.5 人工实测：真实登录页的浮层位置与遮挡、重样式站点的可读性、回车提交行为、iframe、页面脚本可读范围

## 7. 收尾

- [x] 7.1 `docs/features/smart-autofill/` 五份文档
- [x] 7.2 `AGENTS.md` 扩展边界改写与路线图进度同步
- [ ] 7.3 用户确认验收
