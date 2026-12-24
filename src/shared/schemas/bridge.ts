import { z } from 'zod'
import { BRIDGE_REQUEST_TYPES } from '../types/bridge'

/**
 * 桥接请求信封。payload 由 type 决定，主进程按 type 逐类校验。
 * 信封本身不做类型判别，避免未知类型被 zod 直接判为非法消息。
 */
export const bridgeEnvelopeSchema = z
  .object({
    protocolVersion: z.number().int(),
    requestId: z.string().min(1).max(128),
    type: z.string().min(1).max(64),
    payload: z.unknown().optional()
  })
  .strict()

export const bridgeRequestTypesSchema = z.enum(BRIDGE_REQUEST_TYPES as [string, ...string[]])

export const getMatchesPayloadSchema = z
  .object({
    origin: z.string().min(1).max(2048)
  })
  .strict()

export const getFillDataPayloadSchema = z
  .object({
    credentialId: z.string().min(1).max(128),
    itemId: z.string().min(1).max(128).optional()
  })
  .strict()
