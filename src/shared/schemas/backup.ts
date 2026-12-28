import { z } from 'zod'

/**
 * 备份验证/恢复入参：路径由主进程二次校验（同目录 + backup- 命名），
 * 密码只用于本次解密，不落盘、不记录。
 */
export const backupPathInputSchema = z.object({
  path: z.string().min(1).max(4096),
  password: z.string().min(1)
})
