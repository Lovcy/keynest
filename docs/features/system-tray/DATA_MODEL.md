# 系统托盘 · 数据模型

- **文档版本**：v0.1
- **创建日期**：2026-12-28
- **文档状态**：待实现

---

## 1. 范围

本阶段只新增一个应用级设置字段，**不修改 `.vault` 容器格式**，不修改 `VaultPayload`，不新增任何持久化文件。

| 数据载体 | 是否变更 |
| --- | --- |
| `settings.json` | 新增字段 `closeToTray` |
| `.vault` 容器 | 不变 |
| `VaultPayload` / `VAULT_SCHEMA_VERSION` | 不变 |
| `vaultLibrary` 清单 | 不变 |
| 托盘图标资源 | 复用 `resources/icon.png`，不新增 |

---

## 2. 新增字段

```ts
// src/shared/types/settings.ts
export interface AppSettings {
  // ...既有字段
  /** 关闭窗口时隐藏到托盘而非退出；只存行为偏好，不含敏感数据。 */
  closeToTray: boolean
}
```

| 属性 | 值 |
| --- | --- |
| 字段名 | `closeToTray` |
| 类型 | `boolean` |
| 默认值 | `true` |
| 是否敏感 | 否 |
| 写入位置 | `settings.json` 根对象 |
| 可由渲染进程修改 | 是（通过 `settings:update`） |
| 参与 schema 校验 | 是，`z.boolean()` |

---

## 3. settings.json 形态

升级前的典型内容：

```json
{
  "theme": "light",
  "openLastVaultOnStart": true,
  "lastVaultPath": "C:\\Users\\me\\Documents\\我的密码库.vault",
  "recentVaults": ["C:\\Users\\me\\Documents\\我的密码库.vault"],
  "vaultLibrary": [
    {
      "path": "C:\\Users\\me\\Documents\\我的密码库.vault",
      "alias": null,
      "addedAt": "2026-12-20T08:00:00.000Z",
      "lastOpenedAt": "2026-12-28T09:12:00.000Z"
    }
  ],
  "backupReminderEnabled": true,
  "autoBackupEnabled": false
}
```

升级后追加一行：

```json
{
  "closeToTray": true
}
```

---

## 4. 版本与容错

`SETTINGS_VERSION` **保持 2 不变**，理由：

1. `recoverSettings()` 是逐字段读取，`for (const field of SETTINGS_FIELDS) { if (!(field in raw)) continue }`，缺失字段直接使用 `DEFAULT_APP_SETTINGS` 的值；
2. 新字段没有语义迁移需求——旧用户没有「关闭到托盘」的历史意图，直接取默认值 `true` 即为设计意图；
3. 提升版本号会触发 `recovered.version < SETTINGS_VERSION` 分支，该分支现有的唯一动作是把 `openLastVaultOnStart` 强制设为 `true`，与本字段无关，反而会引入不必要的写盘。

三种异常输入的预期结果：

| 输入 | 读取结果 | 其余字段 |
| --- | --- | --- |
| 字段缺失（旧文件） | `true` | 保持原值 |
| `"closeToTray": "yes"`（类型错误） | `true` | 保持原值，不整体隔离文件 |
| `"closeToTray": null` | `true` | 保持原值 |
| 整个 `settings.json` 不是 JSON 对象 | 全部取默认值，原文件被隔离为 `.corrupt` 备份 | — |

`appSettingsSchema` 为 `.strict()`，因此**写入路径**绝不会出现未声明的额外字段；读取路径则由 `recoverSettings` 白名单逐字段挑拣，多余字段被忽略。

---

## 5. 会话状态与托盘菜单的映射

托盘不持久化任何状态，菜单每次从 `SessionService.getSession().status` 现算。

| `SessionStatus` | 托盘语义 | 菜单项 |
| --- | --- | --- |
| `boot` | 未打开密码库 | `open`、`quit` |
| `welcome` | 未打开密码库 | `open`、`quit` |
| `locked` | 已锁定 | `open`、`quit` |
| `unlocked` | 已解锁 | `open`、`lock`、`quit` |

提示文字：

| `SessionStatus` | tooltip |
| --- | --- |
| `boot` / `welcome` | `钥匣 KeyNest · 未打开密码库` |
| `locked` | `钥匣 KeyNest · 已锁定` |
| `unlocked` | `钥匣 KeyNest · 已解锁` |

**任何状态都不写入密码库名称、路径、凭据数量。** 这不是实现偷懒：`resolveTrayTooltip` 的签名不接收 `vaultName`，因此在类型层面就无法把库名带进来。

---

## 6. 进程内状态

| 变量 | 位置 | 生命周期 | 说明 |
| --- | --- | --- | --- |
| `tray` | `src/main/index.ts` 模块级 | 启动到退出 | `TrayService \| null`，创建失败为 `null` |
| `mainWindow` | `src/main/index.ts` 模块级 | 首次创建到 `closed` | 窗口单例，隐藏期间保留引用 |
| `quitting` | 既有 | 退出流程 | 关闭拦截与 `before-quit` 共用的重入标志 |

三者都不持有密钥，也不进入日志。

---

## 7. 日志字段

托盘相关日志沿用现有结构化白名单，只允许：

| 字段 | 取值范围 |
| --- | --- |
| `event` | `tray.started`、`tray.failed`、`tray.refresh_failed` |
| `status` | `boot` / `welcome` / `locked` / `unlocked` |

不记录 `vaultName`、文件路径、窗口标题或任何 payload 片段。键名命中 `/password|secret|token|credential|master/i` 的字段由 `LoggerService` 统一丢弃，托盘不涉及。

---

## 8. 迁移与回滚

- **升级**：无需迁移脚本。旧 `settings.json` 直接被接受，`closeToTray` 取默认值。
- **降级**：旧版本读到含 `closeToTray` 的 `settings.json` 时，`appSettingsSchema` 为 `.strict()`——但旧版本的读取路径同样是 `recoverSettings` 白名单，未知字段被忽略，不会报「文件损坏」。这一点需要在测试中显式覆盖（见 `TEST_PLAN.md` TP-DM-004）。
