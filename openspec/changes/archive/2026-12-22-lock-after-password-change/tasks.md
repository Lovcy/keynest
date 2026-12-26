# Tasks

## 1. 主进程会话

- [x] 1.1 `SessionSnapshot` 增加非敏感 `lockReason`，`getSession` 返回，并在解锁、打开、关闭时清空
- [x] 1.2 改密成功后延迟 1 秒锁定，记录原因 `password-changed`；再次改密、手动锁定、关闭与 dispose 时取消定时器
- [x] 1.3 补充主进程改密后锁定、旧密码失效与新密码解锁测试

## 2. 渲染层提示

- [x] 2.1 `session-store.applySnapshot` 接收 `lockReason`
- [x] 2.2 锁定页在改密原因下显示“主密码已修改，请使用新主密码解锁”
- [x] 2.3 补充锁定页提示与其他锁定原因不显示的测试

## 3. 设置页

- [x] 3.1 更新改密说明为“修改后锁定当前会话”
- [x] 3.2 成功提示“主密码已更新”后等待主进程锁定，保持输入清空与按钮忙碌状态

## 4. 集成验证

- [x] 4.1 补充改密后锁定、旧密码失败、新密码解锁的 E2E
- [x] 4.2 运行 `npm run verify` 与 `npm run test:e2e`，并实际检查锁定页提示

## Workflow follow-up

- 用户确认后使用 `openspec-archive-change` 归档并更新主 specs。
