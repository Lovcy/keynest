# external-import Specification

## Purpose

定义第三方密码管理器导出的明文 CSV 如何被解析、规范化为凭据，以及解析失败的行如何被逐条报告，让用户能从 Chrome、Edge、Firefox 迁移数据，同时保证解析过程不写盘、不联网、不落日志。

## Requirements

### Requirement: 支持来源与列名映射
系统 SHALL 支持解析 Chrome、Edge、Firefox 导出的 CSV。列映射 SHALL 按规范化后的列名进行（忽略大小写、首尾空白与 UTF-8 BOM），未知列 SHALL 被忽略。`url`、`username`、`password` 三列缺失任一时，系统 SHALL 判定为不支持的格式并返回固定错误，SHALL NOT 产生任何凭据。

#### Scenario: 识别 Chrome 或 Edge 导出
- **WHEN** CSV 表头包含 `name`、`url`、`username`、`password`
- **THEN** 系统按列名映射出凭据名称、网址、用户名与密码

#### Scenario: 识别 Firefox 导出
- **WHEN** CSV 表头包含 `url`、`username`、`password` 以及 Firefox 特有的附加列
- **THEN** 系统按列名映射出网址、用户名与密码，附加列被忽略

#### Scenario: 缺少必填列
- **WHEN** CSV 表头缺少 `url`、`username`、`password` 中的任意一列
- **THEN** 系统返回固定「不支持的格式」错误，不产生凭据，也不进入预览

#### Scenario: 空文件
- **WHEN** 选择的文件为空或只有表头没有数据行
- **THEN** 系统返回固定「没有可导入数据」错误，不进入预览

### Requirement: CSV 词法解析
解析 SHALL 遵循 RFC 4180：字段可用双引号包裹，引号内的逗号、换行与连续两个双引号按字面处理；SHALL 容忍 UTF-8 BOM 与 CRLF、LF 行尾。字段值 SHALL 按原始字符串保留，SHALL NOT trim、转数字或改变大小写。

#### Scenario: 引号包裹的字段
- **WHEN** 字段包含逗号、换行或双引号并被双引号包裹
- **THEN** 系统还原出字面值，内嵌逗号与换行不被当作分隔符

#### Scenario: 带 BOM 与 CRLF 的文件
- **WHEN** 文件以 UTF-8 BOM 开头并使用 CRLF 行尾
- **THEN** 系统正确识别表头并逐行解析，BOM 不进入列名

#### Scenario: 密码前导零与空白
- **WHEN** 密码字段为 `001234` 或首尾带空格
- **THEN** 系统按原始字符串保留，不裁剪、不转数字

#### Scenario: 引号未闭合
- **WHEN** 某行的引号未闭合
- **THEN** 系统将该行记为失败并继续解析后续行，不中止整个导入

### Requirement: 逐行失败报告
解析 SHALL 逐行进行，单行失败 SHALL NOT 中止整个导入。失败行 SHALL 记录行号与固定原因（字段数量与表头不符、必填字段缺失、无法识别的内容），SHALL NOT 记录该行的任何字段值。

#### Scenario: 部分行失败
- **WHEN** 文件中部分行字段数量与表头不符
- **THEN** 系统解析成功其余行，并在预览中列出失败行号与固定原因

#### Scenario: 失败记录不含秘密
- **WHEN** 系统展示失败行
- **THEN** 展示内容只含行号与固定原因，不含用户名、密码、网址或备注

#### Scenario: 全部行失败
- **WHEN** 所有数据行都解析失败
- **THEN** 系统返回固定「没有可导入数据」错误，并保留失败行清单供用户查看

### Requirement: 解析资源上限
系统 SHALL 限制第三方导入文件的大小与数据行数：大小上限 16 MiB，数据行上限 20000 行。超限时 SHALL 返回固定错误，SHALL NOT 进入预览，SHALL NOT 修改当前密码库。

#### Scenario: 文件过大
- **WHEN** 选择的 CSV 超过 16 MiB
- **THEN** 系统返回固定「文件过大」错误，不解析，当前密码库不变

#### Scenario: 行数过多
- **WHEN** CSV 的数据行超过 20000 行
- **THEN** 系统返回固定「行数过多」错误，不进入预览

#### Scenario: 读取失败
- **WHEN** 文件在授权后被删除或不可读
- **THEN** 系统返回固定「读取失败」错误，不进入预览

### Requirement: 字段规范化
每行 SHALL 规范化为一个凭据：`url` 原样保留，空字符串合法；名称缺失或为空时 SHALL 由网址的 host 推导，无法推导时使用固定名称；备注列映射为凭据备注；用户名与密码映射为默认账号项。凭据类型 SHALL 默认为 `website`，SHALL NOT 依据密码内容或网址猜测银行卡等其他类型。

#### Scenario: 名称由网址推导
- **WHEN** 某行没有名称列或名称为空，且网址为 `https://example.com/login`
- **THEN** 该凭据名称为 `example.com`

#### Scenario: 空网址
- **WHEN** 某行网址为空
- **THEN** 该凭据以空网址加入，不被判为重复，也不因名称相同而合并

#### Scenario: 不猜测类型
- **WHEN** 某行密码形如银行卡号
- **THEN** 该凭据类型仍为 `website`，不自动转为银行卡

### Requirement: 文件夹映射为分类
导出文件含文件夹或集合列时，系统 SHALL 按规范化名称复用或新建分类，并把凭据归入对应分类；文件不含该列时 SHALL NOT 产生任何分类。

#### Scenario: 同名文件夹复用分类
- **WHEN** 两行属于同一文件夹，且当前密码库已有同名分类
- **THEN** 两行归入同一个已存在的分类，不新建重复分类

#### Scenario: 无文件夹列
- **WHEN** 导出文件不含文件夹列
- **THEN** 凭据的分类为空，当前密码库的分类列表不变

### Requirement: 明文解析安全边界
解析 SHALL NOT 写入任何临时文件，SHALL NOT 发起网络请求，SHALL NOT 把文件内容、字段值或行内容写入日志、错误信息或崩溃报告。解析结果 SHALL 仅存在于内存，导入对话框关闭后丢弃。

#### Scenario: 解析不产生临时文件
- **WHEN** 系统解析一个第三方 CSV
- **THEN** 磁盘上不产生任何中间文件或副本

#### Scenario: 解析不联网
- **WHEN** 系统解析一个第三方 CSV
- **THEN** 不产生任何网络请求

#### Scenario: 日志不含明文
- **WHEN** 解析成功或失败
- **THEN** 日志只记录事件类型、行数与错误码，不出现任何字段值