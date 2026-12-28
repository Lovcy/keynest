import { z } from 'zod'
import { ERROR_CODES } from '../error-codes'
import { TAXONOMY_NAME_MAX_LENGTH } from '../taxonomy'
import { BRIDGE_REQUEST_TYPES } from '../types/bridge'
import { normalizeOptionalUrl } from '../url'
import { credentialTypeSchema } from './vault'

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
    itemId: z.string().min(1).max(128).optional(),
    // 站点校验用的 origin 必填：主进程据此拒绝跨站取密。
    origin: z.string().min(1).max(2048)
  })
  .strict()

/** `GET_TAGS` 不接受任何字段；payload 可省略。 */
export const getTagsPayloadSchema = z.object({}).strict().optional()

/**
 * 浏览器保存内容的 payload。名称与用户名必填非空；密码按原始字符串保留，
 * 因此不做 trim、不限制字符集，只限制长度上限与既有凭据字段一致。
 */
export const saveCredentialPayloadSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    type: credentialTypeSchema,
    username: z.string().min(1).max(256),
    password: z.string().max(1024),
    url: z
      .string()
      .max(2048)
      .refine((value) => normalizeOptionalUrl(value) !== null, {
        message: '网站地址格式不正确'
      }),
    tagNames: z.array(z.string().max(TAXONOMY_NAME_MAX_LENGTH)).max(20)
  })
  .strict()

const errorCodeSchema = z.enum(ERROR_CODES)

/** 界面回执：`result` 与 `errorCode` 互斥，两者都缺时由主进程判为 E_INTERNAL。 */
export const browserSaveReplySchema = z
  .object({
    correlationId: z.string().min(1).max(128),
    result: z
      .object({
        outcome: z.enum(['created', 'merged']),
        credentialId: z.string().min(1).max(128)
      })
      .strict()
      .optional(),
    errorCode: errorCodeSchema.optional()
  })
  .strict()
