# site-matching Specification

## Purpose

定义浏览器站点来源与凭据网址的匹配规则，确保只在 scheme、主机与端口完全一致时返回凭据，避免子域混淆、IDN 同形异义字与跨站误匹配，让扩展只在用户当前真正访问的站点上展示账号。

## Requirements

### Requirement: 来源解析
系统 SHALL 把站点来源解析为 scheme、hostname 与有效端口；只接受 `http` 与 `https`，SHALL 拒绝包含路径、查询、片段、用户名或密码的来源，SHALL NOT 接受空字符串或无法解析的输入。

#### Scenario: 合法来源
- **WHEN** 输入 `https://example.com`
- **THEN** 解析为 scheme `https`、hostname `example.com`、有效端口 `443`

#### Scenario: 含路径的来源被拒绝
- **WHEN** 输入 `https://example.com/login?next=/admin`
- **THEN** 判定为非法来源，不返回匹配结果

#### Scenario: 非 HTTP 来源被拒绝
- **WHEN** 输入 `javascript:alert(1)` 或 `file:///etc/passwd`
- **THEN** 判定为非法来源，不返回匹配结果

#### Scenario: 内嵌凭据被拒绝
- **WHEN** 输入 `https://user:pass@example.com`
- **THEN** 判定为非法来源，不返回匹配结果

### Requirement: 主机名规范化
系统 SHALL 把主机名转为小写、去除末尾点，并把国际化域名转为 ASCII（punycode）后再比较；空主机名 SHALL 判为不匹配。规范化 SHALL NOT 改变主机名的其他部分。

#### Scenario: 大小写与末尾点
- **WHEN** 比较 `Example.COM.` 与 `example.com`
- **THEN** 规范化后相等，判定为同一主机

#### Scenario: IDN 转 ASCII
- **WHEN** 比较 `https://例子.测试` 与 `https://xn--fsqu00a.xn--0zwm56d`
- **THEN** 两者转为同一 ASCII 主机，判定为同一主机

#### Scenario: 同形异义字不匹配
- **WHEN** 比较含西里尔字母 `а` 的 `exаmple.com` 与 `example.com`
- **THEN** punycode 结果不同，判定为不同主机

#### Scenario: 空主机名
- **WHEN** 来源的主机名为空
- **THEN** 判定为非法来源，不返回匹配结果

### Requirement: 精确匹配规则
系统 SHALL 仅在 scheme 相等、规范化 hostname 完全相等且有效端口相等时判定匹配。系统 SHALL NOT 使用 `endsWith` 或任何子域继承规则；默认端口 SHALL 归一化（`http` 为 80、`https` 为 443）。`http` 与 `https` 来源均可匹配，但 scheme 不同不匹配。

#### Scenario: 完全一致匹配
- **WHEN** 凭据网址为 `https://example.com/login`，来源为 `https://example.com`
- **THEN** 判定为匹配

#### Scenario: 子域不匹配
- **WHEN** 凭据网址为 `https://example.com`，来源为 `https://a.example.com`
- **THEN** 判定为不匹配

#### Scenario: 后缀混淆不匹配
- **WHEN** 凭据网址为 `https://example.com`，来源为 `https://example.com.evil.test`
- **THEN** 判定为不匹配

#### Scenario: 前缀混淆不匹配
- **WHEN** 凭据网址为 `https://example.com`，来源为 `https://evil-example.com`
- **THEN** 判定为不匹配

#### Scenario: 端口不同不匹配
- **WHEN** 凭据网址为 `https://example.com:8443`，来源为 `https://example.com`
- **THEN** 判定为不匹配

#### Scenario: 默认端口等价
- **WHEN** 凭据网址为 `https://example.com`，来源为 `https://example.com:443`
- **THEN** 判定为匹配

#### Scenario: scheme 不同不匹配
- **WHEN** 凭据网址为 `https://example.com`，来源为 `http://example.com`
- **THEN** 判定为不匹配

#### Scenario: HTTP 站点可匹配 HTTP 凭据
- **WHEN** 凭据网址为 `http://intranet.local`，来源为 `http://intranet.local`
- **THEN** 判定为匹配

#### Scenario: 凭据无网址不匹配
- **WHEN** 凭据的网址为空字符串
- **THEN** 该凭据对任何来源都不匹配

### Requirement: 批量匹配与排序
系统 SHALL 对一组凭据按精确匹配规则筛选，并按最近使用时间倒序、再按名称稳定排序返回；匹配结果 SHALL NOT 改变凭据本身的顺序或内容。

#### Scenario: 多凭据筛选
- **WHEN** 凭据列表中 3 条匹配当前来源、2 条不匹配
- **THEN** 只返回 3 条匹配凭据

#### Scenario: 排序稳定
- **WHEN** 两条匹配凭据的最近使用时间相同
- **THEN** 按名称升序排列，结果可重复

#### Scenario: 不修改输入
- **WHEN** 完成一次批量匹配
- **THEN** 传入的凭据列表内容与顺序保持不变