# vault-file Specification

## Purpose

定义 `.vault` 本地密码库文件的加密容器格式、两层密钥体系、完整性认证与原子持久化契约，确保磁盘上不存在可读的业务明文，任何篡改或损坏都能被检测并安全拒绝。

## Requirements

### Requirement: 容器布局与版本
系统 SHALL 将密码库保存为单文件容器，依次包含 Magic `PWVB`、2 字节大端 `containerVersion`（当前为 1）、4 字节大端 Header 长度（上限 64 KB）、UTF-8 Header JSON 与加密 payload。系统 SHALL 拒绝 Magic 不匹配、Header 超长或版本高于当前实现的文件，且不得修改原文件或覆盖当前内存数据。

#### Scenario: 读取当前版本容器
- **WHEN** 用户打开由当前应用创建的 `.vault` 文件
- **THEN** 系统读取 Magic、容器版本、Header 与加密 payload，并进入可解锁流程

#### Scenario: 拒绝更高容器版本
- **WHEN** 文件的 `containerVersion` 高于当前实现支持的版本
- **THEN** 系统返回 `E_UNSUPPORTED_VERSION`，提示升级应用，且不修改文件

#### Scenario: 拒绝损坏的 Magic
- **WHEN** 文件开头不是 `PWVB`
- **THEN** 系统返回 `E_FILE_CORRUPT`，不进行解密尝试

### Requirement: 密钥层级与主密码
系统 SHALL 使用 scrypt（N=65536、r=8、p=1、dkLen=32、随机 16 字节 salt，显式设置至少 128 MiB 的 maxmem）从主密码派生 KEK；SHALL 使用 32 字节随机 DEK 加密 payload，并使用 KEK 通过 AES-256-GCM 包裹 DEK。主密码、KEK、DEK SHALL NOT 持久化或以明文写入日志。错误主密码与文件损坏 SHALL 返回统一错误，不区分具体原因。

#### Scenario: 创建时生成随机密钥材料
- **WHEN** 用户创建新的密码库
- **THEN** 系统生成新的随机 salt 与 DEK，并且相同主密码在两次创建中产生不同的 `wrappedDek`

#### Scenario: 正确主密码解包
- **WHEN** 用户输入正确主密码解锁
- **THEN** 系统派生 KEK、解包 DEK，并成功解密 payload

#### Scenario: 错误主密码统一失败
- **WHEN** 用户输入错误主密码
- **THEN** 系统返回 `E_BAD_PASSWORD_OR_CORRUPT`，且不透露错误来源

### Requirement: Payload 加密与完整性
系统 SHALL 将 payload 转为 canonical JSON、gzip 压缩后使用 AES-256-GCM 加密，使用 96 位随机 nonce 与 128 位认证标签；payload 的 AAD SHALL 绑定 Magic、containerVersion 与 Header 原始字节，DEK 包裹的 AAD SHALL 绑定 containerVersion、vaultId、KDF 参数与 cipher 参数。任何 payload、Header 或 `wrappedDek` 字节被改动 SHALL 导致解锁或解密失败。

#### Scenario: 加密往返保持数据一致
- **WHEN** 系统将包含密码库元数据的 payload 加密后重新解密
- **THEN** 解密结果与原始 payload 的 canonical JSON 语义一致

#### Scenario: 篡改 payload 被拒绝
- **WHEN** 文件中的 payload 密文任意一个字节被修改
- **THEN** AES-GCM 认证失败，系统返回 `E_BAD_PASSWORD_OR_CORRUPT`

#### Scenario: 篡改 Header 参数被拒绝
- **WHEN** Header 中的 KDF 参数或 payload nonce 被修改
- **THEN** AAD 认证失败，系统拒绝解密

### Requirement: 原子保存与外部修改检测
系统 SHALL 在目标文件同目录创建临时文件，完整写入、fsync 后通过重命名覆盖目标文件；任一步失败 SHALL 保留原文件不变并返回 `E_SAVE_FAILED`。保存前系统 SHALL 比较打开时记录的 mtime 与 size，发现外部修改时 SHALL 返回 `E_FILE_MODIFIED` 且不覆盖文件。系统 SHALL 在写入前获取该文件的跨进程排他锁，锁冲突时 SHALL 返回 `E_FILE_LOCKED` 且不覆盖文件。

#### Scenario: 成功保存
- **WHEN** 用户提交需要保存的修改且磁盘写入成功
- **THEN** 目标 `.vault` 文件被完整替换，临时文件被清理

#### Scenario: 写入失败保留原文件
- **WHEN** 临时文件写入或重命名失败
- **THEN** 系统返回 `E_SAVE_FAILED`，原 `.vault` 文件内容保持不变

#### Scenario: 外部修改拒绝保存
- **WHEN** 保存前检测到文件 mtime 或 size 与打开时记录不一致
- **THEN** 系统返回 `E_FILE_MODIFIED`，由用户决定重新加载或覆盖

#### Scenario: 锁冲突拒绝保存
- **WHEN** 另一进程持有同一 `.vault` 的写入锁
- **THEN** 系统返回 `E_FILE_LOCKED`，不覆盖文件，当前会话数据不变

### Requirement: 损坏文件处理
系统 SHALL 在打开时校验容器结构、Header 字段、解压输出上限与 JSON 结构；发现损坏或不兼容时 SHALL 返回设计定义的错误码，保留原始文件，且 SHALL NOT 将部分数据写入当前会话或覆盖现有密码库。

#### Scenario: Header 无法解析
- **WHEN** Header 不是有效 UTF-8 JSON 或缺少必要字段
- **THEN** 系统返回 `E_FILE_CORRUPT`，当前会话保持不变

#### Scenario: 解压输出超限
- **WHEN** gzip 解压输出超过配置上限
- **THEN** 系统中止解压并返回 `E_FILE_CORRUPT`

#### Scenario: 数据结构版本过高
- **WHEN** payload 的 `schemaVersion` 高于当前实现支持的版本
- **THEN** 系统返回 `E_UNSUPPORTED_VERSION`，不写回任何数据

### Requirement: 保存前数据一致性校验
系统 SHALL 在写入密码库前校验 payload：`vault.id` 与容器 Header 的 `vaultId` 一致，所有分类、标签、图片引用存在，凭据与账号项 ID 唯一，每条凭据至多一个默认账号项，图片 ID 与内容哈希及声明大小一致。校验失败 SHALL 返回 `E_INVALID_PAYLOAD`，SHALL NOT 写盘或替换原文件。

#### Scenario: 合法 payload 保存
- **WHEN** payload 的引用、ID、默认项与图片内容均一致
- **THEN** 系统按正常流程加密并原子写入文件

#### Scenario: 引用不存在
- **WHEN** 凭据引用了密码库中不存在的分类、标签或图片 ID
- **THEN** 系统返回 `E_INVALID_PAYLOAD`，磁盘文件与当前会话数据保持不变

#### Scenario: 多个默认账号项
- **WHEN** 同一条凭据中有两个账号项标记为默认
- **THEN** 系统拒绝保存并返回 `E_INVALID_PAYLOAD`

#### Scenario: 图片内容不匹配
- **WHEN** 图片资源的 ID 或声明大小与其实际内容哈希、字节长度不一致
- **THEN** 系统拒绝保存并返回 `E_INVALID_PAYLOAD`

#### Scenario: ID 不唯一
- **WHEN** 两条凭据使用相同 ID，或同一凭据内两个账号项使用相同 ID
- **THEN** 系统拒绝保存并返回 `E_INVALID_PAYLOAD`

### Requirement: 主密码轮换后的容器重写

系统 SHALL 在修改主密码时生成新的随机 salt 与 KEK，用新 KEK 重新包裹原有 DEK，并使用该 DEK 与新 Header 重新加密 payload。写入 SHALL 继续使用临时文件、fsync 与重命名；轮换失败 SHALL 保留原文件与当前会话密钥状态，旧主密码不得解锁新文件。写入前系统 SHALL 获取该文件的跨进程排他锁。

#### Scenario: 新密码生效
- **WHEN** 用户成功修改主密码后关闭并重新打开密码库
- **THEN** 旧主密码无法解锁，新主密码可以解锁且 payload 内容保持一致

#### Scenario: 轮换失败保留原文件
- **WHEN** 新容器写入或重命名失败
- **THEN** 系统返回 `E_SAVE_FAILED`，原 `.vault` 文件仍可用旧主密码解锁

#### Scenario: 轮换保留 DEK
- **WHEN** 修改主密码成功
- **THEN** 当前会话无需重新输入新密码即可继续使用，DEK 与 payload 数据不因轮换改变

#### Scenario: 轮换时锁冲突
- **WHEN** 修改主密码时另一进程持有同一 `.vault` 的写入锁
- **THEN** 系统返回 `E_FILE_LOCKED`，不写入文件，会话密钥状态不变

### Requirement: 改密前与兜底备份

系统 SHALL 在修改主密码前创建当前文件的 `pre-rekey` 备份并保留最近 3 份；SHALL 在每次会话首次成功打开或解锁后，若 `.bak` 不存在或早于 24 小时，把当前 `.vault` 复制为 `<vault>.bak`，每会话最多一次。系统 SHALL NOT 在打开失败时自动用 `.bak` 覆盖主文件。

#### Scenario: 改密前备份
- **WHEN** 用户确认修改主密码
- **THEN** 系统先创建带时间戳的 `pre-rekey` 备份，再写入新容器

#### Scenario: 兜底备份刷新
- **WHEN** 会话首次成功打开密码库且 `.bak` 缺失或超过 24 小时
- **THEN** 系统创建或刷新 `.bak`，此后同一会话不再重复创建

#### Scenario: 不自动恢复
- **WHEN** 主文件损坏但 `.bak` 存在
- **THEN** 系统提示可从备份恢复，不自动覆盖主文件

#### Scenario: 备份保留上限
- **WHEN** 已有 3 份 `pre-rekey` 备份后再次修改主密码
- **THEN** 系统创建新备份并清理最旧的一份，始终保留最近 3 份
