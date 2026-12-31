# Design

## Context

见 `proposal.md` 的 Why。相关现状：

- 自动备份开关已存在：`AppSettings.autoBackupEnabled`（默认 `true`），设置页 `SettingsPage.tsx` 有开关，备份页 `BackupPage.tsx` 只有一句只读提示。主进程在定时器触发时才复查开关（`src/main/index.ts` 的 `canRun`），因此关闭开关无需改动调度器。
- 触发规则固定：`src/main/services/auto-backup.ts` 中 `AUTO_BACKUP_DELAY_MS = 5 分钟`，`vault:save` 成功后 `AutoBackupScheduler.schedule(vaultPath)` 防抖重置；定时器触发时若会话仍解锁且路径未变才生成备份。调度状态（是否已排队、何时触发）目前只存在于调度器私有字段，没有任何 IPC 暴露。
- 备份是 `.vault` 文件的原样字节副本（`fs.copyFile`），命名 `<库名>.backup-<时间戳>.vault`，保留 5 份。容器格式为 `PWVB` 魔数 + 2 字节版本 + 4 字节头长 + JSON 头部 + AES-GCM 密文；头部含 `vaultId`（`src/main/services/crypto.ts` 的 `headerSchema`）。每次保存都会换新 `payloadNonce` 并重写头部与密文，因此字节比较能可靠判断「备份之后是否保存过」。
- `backup:list` 当前返回 `BackupInfo[]`（路径、时间、大小），`BackupPage` 一次性拉取整个列表。

## Goals / Non-Goals

**Goals:**

- 备份中心自有开关、规则与下次备份时间、关系标注，三者都在同一次 `backup:list` 调用里拿到，不新增 IPC 通道。
- 关系判定全程免密、只读文件，不进入解密路径，不增加任何敏感数据暴露面。
- 保持现有备份位置、命名、保留份数、恢复流程与安全边界不变。

**Non-Goals:**

- 不做内容级差异（需要解密与主密码），不改触发时机与保留策略。
- 不为「下次备份时间」引入轮询或推送；页面只在挂载、窗口重新获得焦点、开关变化与手动操作后刷新。

## Decisions

### D1 扩展 `backup:list` 返回值，而不是新增通道

**决定**：`backup.list()` 返回 `BackupListResult = { backups: BackupInfo[]; autoBackup: AutoBackupStatus }`，`AutoBackupStatus = { delayMs: number; nextRunAt: string | null }`。

**理由**：开关状态来自渲染进程已有的设置 store，而「下次备份时间」只有主进程知道；两者必须在同一次渲染里一致。把状态并入列表返回值，页面仍然只有一次调用，避免新增 `backup:status` 通道带来的 5 处同步成本与两次调用的时序问题。`nextRunAt` 由主进程按「开关开启 + 会话解锁 + 路径一致」三条与触发条件相同的判断后给出，页面不需要自己推断。

**备选**：新增 `backup:status` 通道 → 放弃，读一次要两次 IPC，且两个结果可能不同步。把延迟时长写进共享常量 → 放弃，调度器已持有 `delayMs`（测试可注入），直接透传即可。

### D2 开关复用设置项，不新增备份中心专属字段

**决定**：备份中心开关直接读写 `autoBackupEnabled`，复用 `useSettingsStore.update({ autoBackupEnabled })`；设置页开关保留，两处天然同步。关闭时不清空已排队定时器，仍由触发时的 `canRun` 判断兜底。

**理由**：多一个字段就会出现「设置页开着、备份中心关着」的分裂状态；`canRun` 在触发时复查开关，关闭即时生效，不需要额外的取消逻辑。

**备选**：在 `settings:update` 后取消定时器 → 放弃，属于对既有调度行为的额外改动，且关闭后再开启时用户反而希望保留原有的排队结果。

### D3 关系判定：先比头部 `vaultId`，再比文件字节

**决定**：`listBackups` 为每份备份计算 `relation`：

1. 读取当前密码库与备份文件的容器头部（只读前 `10 + HEADER_MAX_BYTES` 字节），比较 `vaultId`；不同 → `foreign`。
2. 头部无法解析或文件无法读取 → `unknown`。
3. 同 `vaultId` 时逐块比较两个文件（1 MiB 块，先比大小，首个不同块即返回）→ 相同 `identical`，不同 `changed`。

**理由**：备份就是当前库文件的字节副本，而保存必然重写头部与密文，所以「字节相同」严格等价于「备份之后没有保存过」。只读头部即可区分「不是这个库的备份」，避免把别的库的文件误报成「有修改」。流式比较、大小不同直接返回，避免为大文件整体读入内存；最大 512 MiB 的文件只做一次线性扫描。

**备选**：解密备份比对 `vault.revision` → 放弃，需要主密码且改过主密码的旧备份解不开，属于 Out of Scope。只比大小 → 放弃，大小相同也可能内容不同（例如改写等长字段）。比 `mtime` → 放弃，`copyFile` 不保留源文件的修改时间。

### D4 仅解析头部的函数放在 `crypto.ts`，由 `parseContainer` 复用

**决定**：把 `parseContainer` 中「魔数、版本、头长、头部 JSON schema、字段校验」抽成 `parseContainerHeader(bytes)`，`parseContainer` 先调用它再取密文段；`parseContainer` 原有的长度与密文段校验顺序保持，错误码不变。

**理由**：头部校验规则只能有一份，否则备份列表的判定与解锁路径会对「什么算合法头部」产生分歧。

### D5 页面刷新时机

**决定**：`BackupPage` 在挂载、窗口 `focus`、开关切换后与手动操作后重新拉取列表；不做轮询。

**理由**：`listBackups` 需要对每份备份做一次字节比较，轮询在大密码库上代价不可控；窗口重新获得焦点是用户回到页面最自然的时机。开关切换后必须刷新，否则 `nextRunAt` 会保留关闭前的值。

## Risks / Trade-offs

- **逐字节比较的代价** → 每次打开备份中心会读取当前库与最多 5 份备份（先比大小，不同即返回）。典型密码库在 KB–MB 级可忽略；接近 512 MiB 上限时约一次线性扫描。mitig：只在页面刷新时执行，不轮询、不缓存。
- **「备份后有修改」不能说明改了什么** → 只反映「是否保存过」，主密码变更也会落到这一类。mitig：文案写明「备份后密码库有修改」，不承诺具体内容差异；内容级差异留在后续增量。
- **字节相同 ≠ 内容语义相同** → 若用户保存后又改回原内容，仍会显示「有修改」。mitig：这是「备份之后是否有保存」的准确描述，文案按此措辞。
- **旧备份混入了其他库的同名备份文件** → 会被标为 `foreign`，不参与「是否一致」的判断。mitig：恢复前仍需输入主密码并通过 AEAD 校验，风险不变。
- **排队中的备份在页面停留期间到期** → 不刷新则列表与 `nextRunAt` 不会自动更新。mitig：窗口重新聚焦即刷新；文案用绝对时间，不显示倒计时，避免看似「卡住」。

## Migration Plan

无数据迁移：`.vault` 容器、`settings.json`、备份文件命名与位置都不变；`autoBackupEnabled` 早已存在。回滚为回退渲染进程与主进程代码，旧版本会忽略 `BackupInfo` 新增字段。

## Open Questions

无。需求确认阶段已明确：不引入指定目录、不改触发时机、不做内容级差异。
