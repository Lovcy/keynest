# vault-write-lock Specification

## Purpose

定义同一 `.vault` 文件的跨进程写入互斥契约，防止多个应用实例或进程同时写入导致互相覆盖，并保证锁在异常时可靠释放。

## Requirements

### Requirement: 跨进程写入互斥
系统 SHALL 在写入 `.vault` 文件前获取该文件的跨进程排他锁，持有锁期间 SHALL 阻止其他进程写入同一文件。锁 SHALL 与具体文件路径绑定。

#### Scenario: 获取锁后写入
- **WHEN** 系统准备保存密码库
- **THEN** 先获取该文件的排他锁，再执行原子写入，完成后释放锁

#### Scenario: 不同文件互不阻塞
- **WHEN** 两个进程分别写入不同的 `.vault` 文件
- **THEN** 两者的锁互不影响，可并发写入

### Requirement: 锁冲突处理
系统 SHALL 在无法获取锁时返回明确错误 `E_FILE_LOCKED`，SHALL NOT 覆盖目标文件，SHALL NOT 修改当前会话数据。

#### Scenario: 锁被占用
- **WHEN** 另一进程正持有同一 `.vault` 的写入锁
- **THEN** 系统返回 `E_FILE_LOCKED`，目标文件与当前会话保持不变

### Requirement: 锁释放与异常清理
系统 SHALL 在写入完成、写入失败或进程异常时释放锁；锁 SHALL NOT 因进程崩溃而永久残留并阻塞后续写入。

#### Scenario: 写入失败释放锁
- **WHEN** 写入过程中发生错误
- **THEN** 系统释放锁并返回错误，后续写入可正常获取锁

#### Scenario: 进程崩溃后锁可恢复
- **WHEN** 持有锁的进程异常退出
- **THEN** 锁被释放或可被判定为过期，后续进程可重新获取

### Requirement: 锁与外部修改检测协同
系统 SHALL 在获取锁后重新比对打开时记录的 mtime/size；发现外部修改时 SHALL 返回 `E_FILE_MODIFIED` 并释放锁，不覆盖文件。

#### Scenario: 锁内检测到外部修改
- **WHEN** 获取锁后发现文件 mtime/size 与打开时不一致
- **THEN** 系统返回 `E_FILE_MODIFIED`，释放锁，不覆盖文件