/**
 * zod 校验 schema（payload、凭据、账号项、导入导出参数等）。
 * 主进程在 IPC 边界执行权威校验（TECHNICAL_DESIGN.md §9.5）。
 *
 * 骨架阶段不实现任何逻辑；每条 schema 由对应 OpenSpec 变更增量添加并补测试。
 */
export {}
