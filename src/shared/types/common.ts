import type { ErrorCode } from '../error-codes'

export type IsoDateTime = string

export interface AppError {
  code: ErrorCode
  message: string
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError }
