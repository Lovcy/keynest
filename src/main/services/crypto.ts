import { createCipheriv, createDecipheriv, randomBytes, randomUUID, scrypt } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import { z } from 'zod'
import { canonicalStringify } from '@shared/canonical-json'
import { migrateAndValidatePayload, type MigrationMeta } from '@shared/migrations'
import { vaultPayloadSchema } from '@shared/schemas/vault'
import type { VaultPayload } from '@shared/types/vault'
import { VaultError } from './errors'

export const VAULT_MAGIC = Buffer.from('PWVB', 'ascii')
export const CONTAINER_VERSION = 1
export const HEADER_MAX_BYTES = 64 * 1024
export const VAULT_MAX_BYTES = 512 * 1024 * 1024
export const PAYLOAD_MAX_BYTES = 512 * 1024 * 1024
export const KDF_MAXMEM = 128 * 1024 * 1024
export const SALT_BYTES = 16
export const DEK_BYTES = 32
export const NONCE_BYTES = 12
export const TAG_BYTES = 16

export const DEFAULT_KDF = { n: 65536, r: 8, p: 1 } as const

export interface KdfOptions {
  n: number
  r: number
  p: number
}

const kdfJsonSchema = z.object({
  algo: z.literal('scrypt'),
  n: z.number().int(),
  r: z.number().int(),
  p: z.number().int(),
  keyLength: z.literal(32),
  salt: z.string().min(1)
})

const headerSchema = z.object({
  containerVersion: z.literal(CONTAINER_VERSION),
  vaultId: z.string().uuid(),
  kdf: kdfJsonSchema,
  cipher: z.object({
    algo: z.literal('aes-256-gcm'),
    tagLength: z.literal(TAG_BYTES)
  }),
  wrappedDek: z.object({
    nonce: z.string().min(1),
    data: z.string().min(1)
  }),
  payload: z.object({
    nonce: z.string().min(1),
    compression: z.literal('gzip')
  }),
  appVersion: z.string().min(1)
})

export type VaultHeader = z.infer<typeof headerSchema>

export interface ParsedContainer {
  header: VaultHeader
  headerRaw: Buffer
  payloadCiphertext: Buffer
}

export interface CreatedContainer {
  bytes: Buffer
  header: VaultHeader
  dek: Buffer
}

export interface UnlockedContainer {
  header: VaultHeader
  payload: VaultPayload
  dek: Buffer
  migration: MigrationMeta
}

export interface CreateContainerOptions {
  payload: VaultPayload
  password: string
  appVersion: string
  vaultId?: string
  kdf?: Partial<KdfOptions>
  salt?: Buffer
  dek?: Buffer
  wrapNonce?: Buffer
  payloadNonce?: Buffer
}

function corrupt(): VaultError {
  return new VaultError('E_FILE_CORRUPT')
}

function badPassword(): VaultError {
  return new VaultError('E_BAD_PASSWORD_OR_CORRUPT')
}

function decodeBase64(value: string, expectedLength: number): Buffer {
  const decoded = Buffer.from(value, 'base64')
  if (decoded.length !== expectedLength) throw corrupt()
  return decoded
}

function validateKdfBounds(n: number, r: number, p: number): void {
  const powerOfTwo = n > 0 && (n & (n - 1)) === 0
  if (!powerOfTwo || n < 2 ** 14 || n > 2 ** 20) throw corrupt()
  if (!Number.isInteger(r) || r < 1 || r > 32) throw corrupt()
  if (!Number.isInteger(p) || p < 1 || p > 16) throw corrupt()
}

function versionBytes(): Buffer {
  const buffer = Buffer.alloc(2)
  buffer.writeUInt16BE(CONTAINER_VERSION, 0)
  return buffer
}

function payloadAad(headerRaw: Buffer): Buffer {
  return Buffer.concat([VAULT_MAGIC, versionBytes(), headerRaw])
}

function wrapAad(
  header: Pick<VaultHeader, 'containerVersion' | 'vaultId' | 'kdf' | 'cipher'>
): Buffer {
  return Buffer.from(
    canonicalStringify({
      containerVersion: header.containerVersion,
      vaultId: header.vaultId,
      kdf: header.kdf,
      cipher: header.cipher
    }),
    'utf8'
  )
}

function assertKeyAndNonce(key: Buffer, nonce: Buffer): void {
  if (key.length !== DEK_BYTES) throw corrupt()
  if (nonce.length !== NONCE_BYTES) throw corrupt()
}

function aesGcmEncrypt(plaintext: Buffer, key: Buffer, nonce: Buffer, aad: Buffer): Buffer {
  assertKeyAndNonce(key, nonce)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  cipher.setAAD(aad)
  return Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()])
}

function aesGcmDecrypt(ciphertext: Buffer, key: Buffer, nonce: Buffer, aad: Buffer): Buffer {
  assertKeyAndNonce(key, nonce)
  if (ciphertext.length <= TAG_BYTES) throw badPassword()
  const body = ciphertext.subarray(0, ciphertext.length - TAG_BYTES)
  const tag = ciphertext.subarray(ciphertext.length - TAG_BYTES)
  const decipher = createDecipheriv('aes-256-gcm', key, nonce)
  decipher.setAAD(aad)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(body), decipher.final()])
}

function scryptAsync(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: { N: number; r: number; p: number; maxmem: number }
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, derivedKey) => {
      if (error) reject(error)
      else resolve(derivedKey)
    })
  })
}

export async function deriveKek(password: string, salt: Buffer, kdf: KdfOptions): Promise<Buffer> {
  validateKdfBounds(kdf.n, kdf.r, kdf.p)
  if (salt.length !== SALT_BYTES) throw corrupt()
  try {
    return await scryptAsync(password, salt, DEK_BYTES, {
      N: kdf.n,
      r: kdf.r,
      p: kdf.p,
      maxmem: KDF_MAXMEM
    })
  } catch {
    throw corrupt()
  }
}

function serializeContainer(headerRaw: Buffer, payloadCiphertext: Buffer): Buffer {
  if (headerRaw.length === 0 || headerRaw.length > HEADER_MAX_BYTES) throw corrupt()
  const total = 10 + headerRaw.length + payloadCiphertext.length
  if (total > VAULT_MAX_BYTES) throw corrupt()

  const bytes = Buffer.alloc(total)
  VAULT_MAGIC.copy(bytes, 0)
  bytes.writeUInt16BE(CONTAINER_VERSION, 4)
  bytes.writeUInt32BE(headerRaw.length, 6)
  headerRaw.copy(bytes, 10)
  payloadCiphertext.copy(bytes, 10 + headerRaw.length)
  return bytes
}

function sealWithHeader(
  header: VaultHeader,
  payload: VaultPayload,
  dek: Buffer,
  payloadNonce: Buffer = randomBytes(NONCE_BYTES)
): { bytes: Buffer; header: VaultHeader; headerRaw: Buffer } {
  const parsedPayload = vaultPayloadSchema.safeParse(payload)
  if (!parsedPayload.success) throw new VaultError('E_INVALID_PAYLOAD')
  if (payloadNonce.length !== NONCE_BYTES) throw corrupt()

  const nextHeader: VaultHeader = {
    ...header,
    payload: { nonce: payloadNonce.toString('base64'), compression: 'gzip' }
  }
  const headerRaw = Buffer.from(canonicalStringify(nextHeader), 'utf8')
  if (headerRaw.length > HEADER_MAX_BYTES) throw corrupt()

  const plaintext = gzipSync(Buffer.from(canonicalStringify(parsedPayload.data), 'utf8'), {
    level: 6
  })
  const ciphertext = aesGcmEncrypt(plaintext, dek, payloadNonce, payloadAad(headerRaw))
  return { bytes: serializeContainer(headerRaw, ciphertext), header: nextHeader, headerRaw }
}

export async function createVaultContainer(
  options: CreateContainerOptions
): Promise<CreatedContainer> {
  const vaultId = options.vaultId ?? randomUUID()
  const salt = options.salt ?? randomBytes(SALT_BYTES)
  const dek = options.dek ?? randomBytes(DEK_BYTES)
  const wrapNonce = options.wrapNonce ?? randomBytes(NONCE_BYTES)
  const kdf = { ...DEFAULT_KDF, ...options.kdf }

  if (salt.length !== SALT_BYTES || dek.length !== DEK_BYTES) throw corrupt()
  if (wrapNonce.length !== NONCE_BYTES) throw corrupt()

  const kek = await deriveKek(options.password, salt, kdf)
  let wrappedDek: Buffer
  try {
    const headerForAad: Pick<VaultHeader, 'containerVersion' | 'vaultId' | 'kdf' | 'cipher'> = {
      containerVersion: CONTAINER_VERSION,
      vaultId,
      kdf: {
        algo: 'scrypt' as const,
        n: kdf.n,
        r: kdf.r,
        p: kdf.p,
        keyLength: DEK_BYTES,
        salt: salt.toString('base64')
      },
      cipher: { algo: 'aes-256-gcm' as const, tagLength: TAG_BYTES }
    }
    wrappedDek = aesGcmEncrypt(dek, kek, wrapNonce, wrapAad(headerForAad))
  } finally {
    kek.fill(0)
  }

  const header: VaultHeader = {
    containerVersion: CONTAINER_VERSION,
    vaultId,
    kdf: {
      algo: 'scrypt',
      n: kdf.n,
      r: kdf.r,
      p: kdf.p,
      keyLength: 32,
      salt: salt.toString('base64')
    },
    cipher: { algo: 'aes-256-gcm', tagLength: 16 },
    wrappedDek: {
      nonce: wrapNonce.toString('base64'),
      data: wrappedDek.toString('base64')
    },
    payload: {
      nonce: '',
      compression: 'gzip'
    },
    appVersion: options.appVersion
  }

  const sealed = sealWithHeader(header, options.payload, dek, options.payloadNonce)
  return { bytes: sealed.bytes, header: sealed.header, dek }
}

const CONTAINER_PREFIX_BYTES = 10

/**
 * 只读取并校验容器头部：不解密，也不要求密文段存在。
 * 供「只需要密码库身份」的场景使用，例如备份中心免密判断备份是否属于当前密码库。
 */
export function parseContainerHeader(bytes: Buffer): VaultHeader {
  if (!Buffer.isBuffer(bytes) || bytes.length < CONTAINER_PREFIX_BYTES) throw corrupt()
  if (!bytes.subarray(0, 4).equals(VAULT_MAGIC)) throw corrupt()

  const version = bytes.readUInt16BE(4)
  if (version > CONTAINER_VERSION) throw new VaultError('E_UNSUPPORTED_VERSION')
  if (version !== CONTAINER_VERSION) throw corrupt()

  const headerLength = bytes.readUInt32BE(6)
  if (headerLength === 0 || headerLength > HEADER_MAX_BYTES) throw corrupt()
  if (CONTAINER_PREFIX_BYTES + headerLength > bytes.length) throw corrupt()

  const headerRaw = bytes.subarray(CONTAINER_PREFIX_BYTES, CONTAINER_PREFIX_BYTES + headerLength)

  let header: VaultHeader
  try {
    const parsed = JSON.parse(headerRaw.toString('utf8')) as unknown
    const result = headerSchema.safeParse(parsed)
    if (!result.success) throw corrupt()
    header = result.data
  } catch (error) {
    if (error instanceof VaultError) throw error
    throw corrupt()
  }

  if (header.containerVersion !== version) throw corrupt()
  validateKdfBounds(header.kdf.n, header.kdf.r, header.kdf.p)
  decodeBase64(header.kdf.salt, SALT_BYTES)
  decodeBase64(header.wrappedDek.nonce, NONCE_BYTES)
  decodeBase64(header.wrappedDek.data, DEK_BYTES + TAG_BYTES)
  decodeBase64(header.payload.nonce, NONCE_BYTES)

  return header
}

export function parseContainer(bytes: Buffer): ParsedContainer {
  if (!Buffer.isBuffer(bytes) || bytes.length < CONTAINER_PREFIX_BYTES + TAG_BYTES + 1) {
    throw corrupt()
  }
  if (bytes.length > VAULT_MAX_BYTES) throw corrupt()

  const header = parseContainerHeader(bytes)
  const headerLength = bytes.readUInt32BE(6)
  const headerRaw = Buffer.from(
    bytes.subarray(CONTAINER_PREFIX_BYTES, CONTAINER_PREFIX_BYTES + headerLength)
  )
  const payloadCiphertext = Buffer.from(bytes.subarray(CONTAINER_PREFIX_BYTES + headerLength))
  if (payloadCiphertext.length <= TAG_BYTES) throw corrupt()

  return { header, headerRaw, payloadCiphertext }
}

export async function unlockVaultContainer(
  bytes: Buffer,
  password: string
): Promise<UnlockedContainer> {
  const { header, headerRaw, payloadCiphertext } = parseContainer(bytes)
  const salt = decodeBase64(header.kdf.salt, SALT_BYTES)
  const kek = await deriveKek(password, salt, {
    n: header.kdf.n,
    r: header.kdf.r,
    p: header.kdf.p
  })

  let dek: Buffer
  try {
    dek = aesGcmDecrypt(
      decodeBase64(header.wrappedDek.data, DEK_BYTES + TAG_BYTES),
      kek,
      decodeBase64(header.wrappedDek.nonce, NONCE_BYTES),
      wrapAad(header)
    )
  } catch {
    throw badPassword()
  } finally {
    kek.fill(0)
  }

  let plaintext: Buffer
  try {
    plaintext = aesGcmDecrypt(
      payloadCiphertext,
      dek,
      decodeBase64(header.payload.nonce, NONCE_BYTES),
      payloadAad(headerRaw)
    )
  } catch {
    dek.fill(0)
    throw badPassword()
  }

  let parsedJson: unknown
  try {
    const jsonBytes = gunzipSync(plaintext, { maxOutputLength: PAYLOAD_MAX_BYTES })
    parsedJson = JSON.parse(jsonBytes.toString('utf8')) as unknown
  } catch {
    dek.fill(0)
    throw corrupt()
  }

  const migrated = migrateAndValidatePayload(parsedJson)
  if (!migrated.ok) {
    dek.fill(0)
    throw new VaultError(migrated.code)
  }

  if (migrated.payload.vault.id !== header.vaultId) {
    dek.fill(0)
    throw corrupt()
  }

  return { header, payload: migrated.payload, dek, migration: migrated.migration }
}

export function sealPayload(
  payload: VaultPayload,
  dek: Buffer,
  header: VaultHeader
): { bytes: Buffer; header: VaultHeader } {
  const sealed = sealWithHeader(header, payload, dek)
  return { bytes: sealed.bytes, header: sealed.header }
}
