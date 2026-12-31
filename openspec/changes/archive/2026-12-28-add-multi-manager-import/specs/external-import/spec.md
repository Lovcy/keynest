# Spec Delta

## MODIFIED Requirements

### Requirement: 支持来源与列名映射

系统 SHALL 支持解析 Chrome、Edge、Firefox、Bitwarden、1Password、LastPass 与 KeePass/KeePassXC 导出的 CSV。列映射 SHALL 按来源规则表进行，列名匹配 SHALL 忽略大小写、首尾空白与 UTF-8 BOM；未知列 SHALL 被忽略。某来源的必填列缺失任一时，系统 SHALL 判定为不支持的格式并返回固定错误，SHALL NOT 产生任何凭据。

#### Scenario: 识别 Chrome 或 Edge 导出
- **WHEN** CSV 表头包含 `name`、`url`、`username`、`password`
- **THEN** 系统按列名映射出凭据名称、网址、用户名与密码

#### Scenario: 识别 Firefox 导出
- **WHEN** 表头包含 `url`、`username`、`password` 以及 Firefox 特有的附加列
- **THEN** 系统按列名映射出网址、用户名与密码，附加列被忽略

#### Scenario: 识别 Bitwarden 导出
- **WHEN** 表头包含 `login_uri`、`login_username`、`login_password`
- **THEN** 系统映射出网址、用户名与密码，`name` 与 `notes` 分别映射为名称与备注

#### Scenario: 识别 1Password 导出
- **WHEN** 表头包含 `Title`、`Url`、`Username`、`Password`、`Notes`
- **THEN** 系统映射出名称、网址、用户名、密码与备注

#### Scenario: 识别 LastPass 导出
- **WHEN** 表头包含 `url`、`username`、`password`、`extra`、`name`
- **THEN** 系统映射出网址、用户名、密码、备注与名称

#### Scenario: 识别 KeePass 或 KeePassXC 导出
- **WHEN** 表头包含 `Account`、`Login Name`、`Password`、`Web Site`、`Comments`
- **THEN** 系统映射出名称、用户名、密码、网址与备注

#### Scenario: 缺少必填列
- **WHEN** CSV 表头缺少该来源必填列中的任意一列
- **THEN** 系统返回固定「不支持的格式」错误，不产生凭据，也不进入预览

#### Scenario: 空文件
- **WHEN** 选择的文件为空或只有表头没有数据行
- **THEN** 系统返回固定「没有可导入数据」错误，不进入预览

### Requirement: 字段规范化

每行 SHALL 规范化为一个凭据：`url` 原样保留，空字符串合法；名称缺失或为空时 SHALL 由网址的 host 推导，无法推导时使用固定名称；备注列映射为凭据备注；用户名与密码映射为默认账号项；分组列映射为标签；收藏列映射为 `favorite`。凭据类型 SHALL 一律为 `website`，SHALL NOT 依据来源的 `type` 列、密码内容或网址猜测银行卡等其他类型。

#### Scenario: 名称由网址推导
- **WHEN** 某行没有名称列或名称为空，且网址为 `https://example.com/login`
- **THEN** 该凭据名称为 `example.com`

#### Scenario: 空网址
- **WHEN** 某行网址为空
- **THEN** 该凭据以空网址加入，不被判为重复，也不因名称相同而合并

#### Scenario: 不猜测类型
- **WHEN** 某行密码形如银行卡号
- **THEN** 该凭据类型仍为 `website`，不自动转为银行卡

#### Scenario: Bitwarden 的 card 行
- **WHEN** Bitwarden 导出中某行 `type` 为 `card`
- **THEN** 该记录以 `website` 类型导入，只保留名称与备注

### Requirement: 解析资源上限

系统 SHALL 限制第三方导入文件的大小与数据行数：大小上限 64 MiB，数据行上限 20000 行。超限时 SHALL 返回固定错误，SHALL NOT 进入预览，SHALL NOT 修改当前密码库。

#### Scenario: 文件过大

- **WHEN** 选择的 CSV 超过 64 MiB
- **THEN** 系统返回固定「文件过大」错误，不解析，当前密码库不变

#### Scenario: 行数过多

- **WHEN** CSV 的数据行超过 20000 行
- **THEN** 系统返回固定「行数过多」错误，不进入预览

#### Scenario: 读取失败

- **WHEN** 文件在授权后被删除或不可读
- **THEN** 系统返回固定「读取失败」错误，不进入预览

## ADDED Requirements

### Requirement: 来源识别

系统 SHALL 在解析前按表头特征识别来源，并在预览中显示识别结果。识别失败或存在歧义时，系统 SHALL 要求用户手动指定来源，SHALL NOT 直接拒绝导入。用户手动指定的来源 SHALL 覆盖自动识别结果。

#### Scenario: 识别成功

- **WHEN** 表头唯一匹配某一来源的特征列
- **THEN** 系统识别该来源并在预览中显示来源名称

#### Scenario: 无法识别时手选来源

- **WHEN** 表头不匹配任何已知来源特征
- **THEN** 系统提示无法识别来源并允许用户手动选择，选择后才继续解析

#### Scenario: 多个候选按区分性列消歧

- **WHEN** 表头同时匹配 LastPass 与 Firefox 的必填列
- **THEN** 系统按区分性列的命中数判定为 `lastpass`

#### Scenario: 用户覆盖识别结果

- **WHEN** 自动识别出某来源但用户手动改选另一来源
- **THEN** 系统按用户选择的来源应用列映射

### Requirement: 分组列映射为标签

系统 SHALL 把来源的分组列映射为标签。标签 SHALL 按名称去重复用，同一批次内同名分组 SHALL 只产生一个标签。空值或纯空白 SHALL 被忽略。系统 SHALL NOT 拆分嵌套路径，SHALL 按原始字符串保留为单个标签名。

#### Scenario: 分组映射为标签

- **WHEN** Bitwarden 导出中某行的 `folder` 为 `工作`
- **THEN** 该凭据带上名为 `工作` 的标签

#### Scenario: 同名分组复用

- **WHEN** 多条记录属于同一分组
- **THEN** 只产生一个标签，多条记录共用其标签标识

#### Scenario: 嵌套分组不拆分

- **WHEN** LastPass 的 `grouping` 为 `工作/研发`
- **THEN** 系统产生名为 `工作/研发` 的单个标签

#### Scenario: 空分组不产生标签

- **WHEN** 某行分组列为空或纯空白
- **THEN** 该凭据不带标签

### Requirement: 收藏映射

系统 SHALL 把 Bitwarden 的 `favorite` 与 LastPass 的 `fav` 映射为凭据的收藏状态。真值判定 SHALL 只接受 `1` 与 `true`（忽略大小写），其余值按非收藏处理。1Password 导出中的归档类列 SHALL 被忽略，SHALL NOT 映射为收藏。

#### Scenario: 收藏为真

- **WHEN** Bitwarden 某行 `favorite` 为 `1`
- **THEN** 该凭据的收藏状态为真

#### Scenario: 收藏为假

- **WHEN** LastPass 某行 `fav` 为空或 `0`
- **THEN** 该凭据的收藏状态为假

#### Scenario: 归档列不映射为收藏

- **WHEN** 1Password 导出中某行带有归档标记
- **THEN** 该凭据的收藏状态不受影响

### Requirement: 数据丢失披露

对于被丢弃的字段，导入界面 SHALL 给出常驻且来源相关的说明，SHALL NOT 静默丢弃用户数据。说明 SHALL 至少覆盖 Bitwarden 的 card 与 identity 专用字段、TOTP 与自定义字段，以及各来源的其他未映射字段。

#### Scenario: 展示披露说明

- **WHEN** 用户选择来源为 Bitwarden
- **THEN** 界面显示 card 与 identity 记录的专用字段、TOTP 与自定义字段不会被导入

#### Scenario: 披露说明随来源变化

- **WHEN** 用户从 Bitwarden 切换到 KeePass
- **THEN** 界面显示与 KeePass 对应的披露说明

### Requirement: 原生格式拒绝

用户选择 `.kdbx`、`.1pux` 或其他非 CSV 文件时，系统 SHALL 返回固定「不支持的导入格式」错误，并提示需先在原管理器中导出为 CSV。系统 SHALL NOT 尝试解析原生加密格式，SHALL NOT 读取该文件内容。

#### Scenario: 选择 .kdbx

- **WHEN** 用户选择 KeePass 原生 `.kdbx` 文件
- **THEN** 系统返回固定错误并提示先导出为 CSV，不读取文件内容

#### Scenario: 选择 .1pux

- **WHEN** 用户选择 1Password 原生 `.1pux` 文件
- **THEN** 系统返回固定错误并提示先导出为 CSV，不读取文件内容

### Requirement: 钥匣 CSV 模板来源

系统 SHALL 把 `名称`、`网址`、`用户名`、`密码`、`备注`、`标签`、`图标` 这一组列识别为「钥匣 CSV 模板」来源，并与本应用导出的模板互相导入。该来源的必填列 SHALL 为 `名称` 与 `网址`；`标签` 列 SHALL 按逗号拆分为多个标签；`图标` 列 SHALL 取值为与 CSV 同目录的图片文件名。

#### Scenario: 模板表头被识别

- **WHEN** CSV 表头为 `名称,网址,用户名,密码,备注,标签,图标`
- **THEN** 系统识别来源为「钥匣 CSV 模板」，并按列映射出名称、网址、用户名、密码与备注

#### Scenario: 标签按逗号拆分

- **WHEN** 模板某行 `标签` 列为 `工作,重要`
- **THEN** 该凭据带上 `工作` 与 `重要` 两个标签

#### Scenario: 图标按同目录文件名解析

- **WHEN** 模板某行 `图标` 列为 `logo.png`，且 CSV 同目录存在该 PNG 文件
- **THEN** 该凭据带上解析出的图标

#### Scenario: 图标缺失或被跳过

- **WHEN** 图标列填写的文件名在 CSV 同目录不存在、不可读或格式不受支持
- **THEN** 系统跳过该图标并在预览中列出被跳过的图标，凭据本身照常导入

#### Scenario: 图标列不接受路径

- **WHEN** 图标列取值为 `../secret.png` 或包含目录分隔符的其他取值
- **THEN** 系统拒绝解析该图标，只允许 CSV 目录内的文件名

### Requirement: CSV 编码自动识别

导入 SHALL 按字节自动识别 CSV 文本编码，覆盖 UTF-8（带或不带 BOM）、UTF-16LE、UTF-16BE 与 GB18030。系统 SHALL NOT 要求用户在导入前转换编码。识别顺序 SHALL 先按 BOM 判断，再按 UTF-8 合法性判断，最后回退到 GB18030；理由是 UTF-16LE 的中文文本字节本身可能是合法 ASCII，先按 UTF-8 判定会解成乱码。

#### Scenario: Excel 在中文 Windows 上另存的 CSV

- **WHEN** 用户把模板用 Excel 打开、填写后以「CSV（逗号分隔）」另存（GB18030、无 BOM）
- **THEN** 系统按 GB18030 解码，表头正确匹配「钥匣 CSV 模板」来源并正常进入预览

#### Scenario: UTF-8 带 BOM 的模板

- **WHEN** 用户导入本应用导出的原始模板
- **THEN** 系统按 UTF-8 解码并剥离 BOM

#### Scenario: Excel「Unicode 文本」导出的 UTF-16

- **WHEN** 文件带 UTF-16LE 或 UTF-16BE 的 BOM
- **THEN** 系统按对应 UTF-16 变体解码

#### Scenario: 编码无法识别

- **WHEN** 文件既不是合法 UTF-8、也没有已知 BOM
- **THEN** 系统按 GB18030 解码；若表头仍无法匹配任何来源，按既有规则返回「不支持的导入格式」

### Requirement: Excel 嵌入图片的明确提示

当「图标」列的取值是 Excel 嵌入单元格图片的公式（形如 `=DISPIMG("ID_...",1)`）时，系统 SHALL 给出与「文件缺失」不同的固定提示，说明嵌入图片不会随 CSV 导出，并指引用户改为放置图片文件后填写文件名。该类图标 SHALL NOT 被当作文件缺失处理。

#### Scenario: 图标列是嵌入图片公式

- **WHEN** 图标列取值为 `=DISPIMG("ID_...",1)`
- **THEN** 预览的图标清单显示「Excel 嵌入单元格的图片不会随 CSV 导出」并指引改用文件名，凭据本身照常导入

#### Scenario: 图标列是缺失的普通文件名

- **WHEN** 图标列取值为同目录不存在的 `logo.png`
- **THEN** 预览显示「图标文件缺失、无法读取或格式不支持」，与嵌入图片的提示区分开

## REMOVED Requirements

### Requirement: 忽略文件夹列

**Reason**: 分组列现在映射为标签（见 ADDED 的「分组列映射为标签」），「忽略文件夹列」的行为已被取代。

**Migration**: 无需迁移；导入结果会新增标签，用户可在应用内管理或删除这些标签。
