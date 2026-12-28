import type { ErrorCode } from '@shared/error-codes'

export class VaultError extends Error {
  readonly code: ErrorCode

  constructor(code: ErrorCode) {
    super(code)
    this.name = 'VaultError'
    this.code = code
  }
}
