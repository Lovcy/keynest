# 系统托盘 · 测试计划

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **文档状态**：待实现
- **门禁**：`npm run verify` 全绿 + `npm run test:e2e` 通过 + §6 实测项有真实记录

---

## 1. 测试分层原则

系统托盘的图标与系统托盘区域无法被 Playwright 观察，因此采用三层：

| 层 | 覆盖内容 | 执行方式 |
| --- | --- | --- |
| 单元 | 菜单构建、提示文字、`TrayService` 生命周期、设置容错 | `npm run test` |
| 集成 | IPC 契约不变、设置读写往返 | `npm run test` |
| 端到端 | 窗口关闭行为、二次启动恢复、设置项生效 | `npm run test:e2e` |
| 人工实测 | 系统托盘实际交互、自动锁定在隐藏时仍生效 | 见 §6 |

托盘不可用于 E2E 的断言，因此**不得**把托盘行为标记为「E2E 通过」。

---

## 2. 单元测试

### 2.1 `src/test/unit/main/tray-menu.test.ts`（新增）

| 编号 | 用例 | 断言 |
| --- | --- | --- |
| TP-TM-001 | `buildTrayMenu('unlocked')` | 恰为 `['open', 'lock', 'quit']` |
| TP-TM-002 | `buildTrayMenu('locked')` | 恰为 `['open', 'quit']`，**不含 `lock`** |
| TP-TM-003 | `buildTrayMenu('welcome')` | 恰为 `['open', 'quit']` |
| TP-TM-004 | `buildTrayMenu('boot')` | 与 `'welcome'` 结果相同 |
| TP-TM-005 | 顺序恒定 | `open` 永远在首位，`quit` 永远在末位 |
| TP-TM-006 | `resolveTrayTooltip('unlocked')` | `'钥匣 KeyNest · 已解锁'` |
| TP-TM-007 | `resolveTrayTooltip('locked')` | `'钥匣 KeyNest · 已锁定'` |
| TP-TM-008 | `resolveTrayTooltip('welcome')` / `('boot')` | `'钥匣 KeyNest · 未打开密码库'` |
| TP-TM-009 | 提示文字不含库名 | 用包含 `我的密码库` 的字符串做对照，断言结果中不出现该子串 |

### 2.2 `src/test/unit/main/tray-service.test.ts`（新增）

用假 `Tray` / `Menu` 实现，不断言 Electron 真实行为。

| 编号 | 用例 | 断言 |
| --- | --- | --- |
| TP-TS-001 | `start()` | 创建 1 个 `Tray`，调用 `setToolTip` 与 `setContextMenu` 各 1 次，注册 1 个 `click` 监听 |
| TP-TS-002 | `refresh()` | 每次调用都重建菜单（调用计数递增），`setToolTip` 用最新状态文案 |
| TP-TS-003 | 托盘左键 | 触发 `click` 后 `onOpenWindow` 被调用 1 次 |
| TP-TS-004 | 菜单项点击 | 逐个触发 `click` 回调，`onOpenWindow` / `onLock` / `onQuit` 分别被调用 |
| TP-TS-005 | 锁定项不存在时 | 未解锁状态下模板中不存在 `lock` 项，无法点击 |
| TP-TS-006 | `dispose()` | 调用 `tray.destroy()`，且再次 `dispose()` 不重复调用 |
| TP-TS-007 | `start()` 抛错 | 错误向上抛出，由 `index.ts` 降级；不产生半初始化状态 |

### 2.3 `src/test/unit/main/settings-close-to-tray.test.ts`（新增）

| 编号 | 用例 | 断言 |
| --- | --- | --- |
| TP-SET-001 | `settings.json` 无 `closeToTray` | 读出 `true`，其余字段保持原值 |
| TP-SET-002 | `closeToTray: false` | 读出 `false` |
| TP-SET-003 | `closeToTray: "yes"` | 回退 `true`，不隔离整个文件 |
| TP-SET-004 | `closeToTray: null` | 回退 `true` |
| TP-SET-005 | `update({ closeToTray: false })` | 持久化后重新 `load()` 仍为 `false` |
| TP-SET-006 | 旧版本读取含新字段的文件 | 不判定为损坏，其余字段正常恢复（降级兼容，见 `DATA_MODEL.md` §8） |

---

## 3. 集成测试

### 3.1 IPC 契约

| 编号 | 用例 | 断言 |
| --- | --- | --- |
| TP-IPC-001 | 现有契约测试 | 通道数量与签名不变，`npm run test -- src/test/unit/framework/ipc-contract.test.ts` 全绿 |
| TP-IPC-002 | `settings:update` 接受 `closeToTray` | 返回值中该字段为更新后的值，且已落盘 |

### 3.2 窗口关闭决策

把关闭决策抽成可测的纯判断，避免在 E2E 里反复起进程：

```ts
export function resolveCloseAction(input: {
  quitting: boolean
  closeToTray: boolean
}): 'destroy' | 'hide'
```

| 编号 | 用例 | 结果 |
| --- | --- | --- |
| TP-CL-001 | `{ quitting: true, closeToTray: true }` | `'destroy'` |
| TP-CL-002 | `{ quitting: true, closeToTray: false }` | `'destroy'` |
| TP-CL-003 | `{ quitting: false, closeToTray: true }` | `'hide'` |
| TP-CL-004 | `{ quitting: false, closeToTray: false }` | `'destroy'` |

`true / true` 这一项是本设计最关键的边界：清理链执行期间必须放行销毁，否则进程卡在关闭前无法退出。

---

## 4. 端到端测试

`src/test/e2e/tray-window.spec.ts`（新增），复用现有的 Electron 启动夹具。

| 编号 | 用例 | 步骤 | 断言 |
| --- | --- | --- | --- |
| TP-E2E-001 | 默认关闭到托盘 | 启动应用 → 打开设置 → 确认开关默认开启 → 关闭窗口 | 窗口不可见但进程存活；再次触发窗口显示逻辑后可恢复 |
| TP-E2E-002 | 关闭改为退出 | 在设置中关闭开关 → 关闭窗口 | 进程退出 |
| TP-E2E-003 | 设置持久化 | 关闭开关 → 重启应用 | 开关仍为关闭 |
| TP-E2E-004 | 未保存修改不丢 | 解锁后新增一条凭据但不点保存 → 关闭窗口 → 恢复窗口 | 凭据仍在列表内 |

无法覆盖的部分（托盘图标可见性、右键菜单实际弹出）**必须**在汇报中如实标注为人工实测项。

---

## 5. 安全断言

| 编号 | 用例 | 断言 |
| --- | --- | --- |
| TP-SEC-001 | 托盘提示不含秘密 | 对三态分别断言结果中不出现密码、库名、路径 |
| TP-SEC-002 | 日志不含库名 | 触发 `tray.*` 事件后检查日志行，不得出现 `vaultName` 等字段 |
| TP-SEC-003 | 隐藏期间锁定仍生效 | 见 §6 实测项 E-002 |
| TP-SEC-004 | 托盘退出后进程结束 | 解锁态点击「退出」后，进程不存在，临时文件已清理 |

---

## 6. 人工实测项（必须真实执行并记录）

Electron 的系统托盘与窗口可见性无法在 CI 中完整验证，以下三项必须在真实 Windows 环境执行，并记录实际结果：

| 编号 | 场景 | 通过标准 |
| --- | --- | --- |
| E-001 | 启动后托盘图标出现，右键弹出三项菜单 | 菜单项与当前会话状态一致 |
| E-002 | 解锁后关闭窗口（`closeToTray = true`），静置超过自动锁定时长 | 会话自动锁定；恢复窗口后需重新输入主密码 |
| E-003 | 窗口隐藏时休眠系统，再唤醒 | 会话已锁定 |
| E-004 | 窗口隐藏时锁屏（Win+L）再解锁 | 会话已锁定 |
| E-005 | 窗口隐藏时双击程序图标 | 原窗口恢复，不出现第二个进程 |
| E-006 | 解锁态点击托盘「退出」 | 进程结束，剪贴板中的密码被清除 |

**未执行或未通过的项目必须标注「NOT RUN」或「FAIL」，不得标记为通过。** 这是 `AGENTS.md` §3 的硬性要求。

---

## 7. 回归范围

以下既有测试必须保持通过，不得通过放宽断言来「修好」：

| 范围 | 原因 |
| --- | --- |
| 窗口安全基线 | 本阶段不改动 `buildWebPreferences`，需确认未被间接影响 |
| 退出清理链 | 新增退出入口，需确认五步清理仍按序执行 |
| 自动锁定与休眠锁定 | 窗口可见性变化不得改变锁定时序 |
| 剪贴板清理 | 退出路径新增，剪贴板清零不得遗漏 |
| 设置容错 | 新增字段不得影响既有字段的恢复行为 |
| 导入导出与多密码库 | 本阶段不涉及，但属高风险模块，需整轮回归 |

---

## 8. 完成判据

- [ ] `npm run verify` 全绿（typecheck + lint + format:check + test + openspec:validate）
- [ ] 新增单元测试覆盖 §2 全部用例
- [ ] E2E §4 全部用例通过
- [ ] §6 人工实测项有真实执行记录，未执行的标注 NOT RUN
- [ ] 安全断言 §5 全部通过
- [ ] 回归范围 §7 无新增失败
