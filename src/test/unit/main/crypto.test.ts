import { createCipheriv, randomUUID } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { canonicalStringify } from '@shared/canonical-json'
import { registerMigration, resetMigrationsForTests } from '@shared/migrations'
import type { VaultPayload } from '@shared/types/vault'
import {
  CONTAINER_VERSION,
  DEFAULT_KDF,
  NONCE_BYTES,
  VAULT_MAGIC,
  createVaultContainer,
  deriveKek,
  parseContainer,
  parseContainerHeader,
  sealPayload,
  unlockVaultContainer,
  type VaultHeader
} from '../../../main/services/crypto'

const FAST_KDF = { n: 16384, r: 8, p: 1 }
const PASSWORD = 'correct horse battery staple'

function makePayload(vaultId: string, name = '测试密码库'): VaultPayload {
  const now = '2026-12-17T00:00:00.000Z'
  return {
    trash: [],
    schemaVersion: 5,
    vault: {
      id: vaultId,
      name,
      createdAt: now,
      updatedAt: now,
      revision: 1,
      lastExportedAt: null,
      settings: { autoLockMinutes: 15, clipboardClearSeconds: 30 }
    },
    tags: [],
    images: {},
    credentials: []
  }
}

async function createTestContainer(name = '测试密码库') {
  const vaultId = randomUUID()
  const payload = makePayload(vaultId, name)
  const created = await createVaultContainer({
    payload,
    password: PASSWORD,
    appVersion: '0.1.0-test',
    vaultId,
    kdf: FAST_KDF,
    salt: Buffer.alloc(16, 1),
    dek: Buffer.alloc(32, 2),
    wrapNonce: Buffer.alloc(12, 3),
    payloadNonce: Buffer.alloc(12, 4)
  })
  return { vaultId, payload, created }
}

function rebuildWithHeader(bytes: Buffer, header: unknown, payloadCiphertext: Buffer): Buffer {
  const headerRaw = Buffer.from(canonicalStringify(header), 'utf8')
  const rebuilt = Buffer.concat([bytes.subarray(0, 10), headerRaw, payloadCiphertext])
  rebuilt.writeUInt32BE(headerRaw.length, 6)
  return rebuilt
}

/** 测试专用：绕过 `sealPayload` 的 schema 校验，封装任意版本的 payload。 */
function sealRawPayload(payload: unknown, dek: Buffer, header: VaultHeader): Buffer {
  const nonce = Buffer.alloc(NONCE_BYTES, 9)
  const nextHeader: VaultHeader = {
    ...header,
    payload: { nonce: nonce.toString('base64'), compression: 'gzip' }
  }
  const headerRaw = Buffer.from(canonicalStringify(nextHeader), 'utf8')
  const plaintext = gzipSync(Buffer.from(canonicalStringify(payload), 'utf8'), { level: 6 })

  const cipher = createCipheriv('aes-256-gcm', dek, nonce)
  cipher.setAAD(Buffer.concat([VAULT_MAGIC, Buffer.from([0, CONTAINER_VERSION]), headerRaw]))
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()])

  const bytes = Buffer.alloc(10 + headerRaw.length + ciphertext.length)
  VAULT_MAGIC.copy(bytes, 0)
  bytes.writeUInt16BE(CONTAINER_VERSION, 4)
  bytes.writeUInt32BE(headerRaw.length, 6)
  headerRaw.copy(bytes, 10)
  ciphertext.copy(bytes, 10 + headerRaw.length)
  return bytes
}

describe('密钥派生', () => {
  it('派生 32 字节 KEK，且同 salt 稳定、不同 salt 不同', async () => {
    const saltA = Buffer.alloc(16, 7)
    const saltB = Buffer.alloc(16, 8)
    const kekA = await deriveKek(PASSWORD, saltA, FAST_KDF)
    const kekB = await deriveKek(PASSWORD, saltA, FAST_KDF)
    const kekC = await deriveKek(PASSWORD, saltB, FAST_KDF)

    expect(kekA).toHaveLength(32)
    expect(kekA.equals(kekB)).toBe(true)
    expect(kekA.equals(kekC)).toBe(false)
  })
})

describe('容器创建与解析', () => {
  it('写入固定布局且 Header 不含业务明文', async () => {
    const { created, payload } = await createTestContainer()

    expect(created.bytes.subarray(0, 4).toString('ascii')).toBe('PWVB')
    expect(created.bytes.readUInt16BE(4)).toBe(CONTAINER_VERSION)

    const parsed = parseContainer(created.bytes)
    expect(parsed.headerRaw.length).toBe(created.bytes.readUInt32BE(6))
    expect(parsed.header.vaultId).toBe(payload.vault.id)
    expect(parsed.header.kdf.salt).toBe(Buffer.alloc(16, 1).toString('base64'))
    expect(parsed.header.wrappedDek.nonce).toBe(Buffer.alloc(12, 3).toString('base64'))
    expect(parsed.header.payload.nonce).toBe(Buffer.alloc(12, 4).toString('base64'))

    expect(created.bytes.includes(Buffer.from(PASSWORD))).toBe(false)
    expect(created.bytes.includes(Buffer.from('测试密码库'))).toBe(false)
  })

  it('正确密码可完整解出 payload', async () => {
    const { created, payload } = await createTestContainer()
    const unlocked = await unlockVaultContainer(created.bytes, PASSWORD)
    expect(unlocked.payload).toEqual(payload)
    expect(unlocked.header.vaultId).toBe(payload.vault.id)
    expect(unlocked.dek).toHaveLength(32)
  })

  it('错误密码返回统一错误', async () => {
    const { created } = await createTestContainer()
    await expect(unlockVaultContainer(created.bytes, 'wrong password')).rejects.toMatchObject({
      code: 'E_BAD_PASSWORD_OR_CORRUPT'
    })
  })

  it('生产 KDF 参数可正常创建与解锁', async () => {
    const vaultId = randomUUID()
    const created = await createVaultContainer({
      payload: makePayload(vaultId),
      password: PASSWORD,
      appVersion: '0.1.0-test',
      vaultId
    })
    expect(created.header.kdf.n).toBe(DEFAULT_KDF.n)
    const unlocked = await unlockVaultContainer(created.bytes, PASSWORD)
    expect(unlocked.payload.vault.id).toBe(vaultId)
  }, 20_000)

  it('保存时更换 payload nonce 并重新加密', async () => {
    const { created, payload } = await createTestContainer()
    const next: VaultPayload = {
      ...payload,
      vault: { ...payload.vault, name: '改名后的库', revision: 2 }
    }
    const sealed = sealPayload(next, created.dek, created.header)
    expect(sealed.header.payload.nonce).not.toBe(created.header.payload.nonce)

    const unlocked = await unlockVaultContainer(sealed.bytes, PASSWORD)
    expect(unlocked.payload.vault.name).toBe('改名后的库')
    expect(unlocked.payload.vault.revision).toBe(2)
  })
})

describe('容器头部解析', () => {
  it('只读头部即可得到 vaultId，不需要密文段', async () => {
    const { created, vaultId } = await createTestContainer()
    const headerLength = created.bytes.readUInt32BE(6)
    const headerOnly = created.bytes.subarray(0, 10 + headerLength)

    expect(parseContainerHeader(headerOnly).vaultId).toBe(vaultId)
    expect(parseContainerHeader(created.bytes).vaultId).toBe(vaultId)
  })

  it('头部截断、缺少载荷或头部非法时返回 E_FILE_CORRUPT', async () => {
    const { created } = await createTestContainer()

    expect(() => parseContainerHeader(created.bytes.subarray(0, 20))).toThrowError(
      expect.objectContaining({ code: 'E_FILE_CORRUPT' })
    )

    const missingPayload = created.bytes.subarray(0, 10 + created.bytes.readUInt32BE(6))
    expect(() => parseContainer(missingPayload)).toThrowError(
      expect.objectContaining({ code: 'E_FILE_CORRUPT' })
    )

    const parsed = parseContainer(created.bytes)
    const badHeader = rebuildWithHeader(
      created.bytes,
      { ...parsed.header, vaultId: 'not-a-uuid' },
      parsed.payloadCiphertext
    )
    expect(() => parseContainerHeader(badHeader)).toThrowError(
      expect.objectContaining({ code: 'E_FILE_CORRUPT' })
    )
  })

  it('容器版本高于当前版本时返回 E_UNSUPPORTED_VERSION', async () => {
    const { created } = await createTestContainer()
    const badVersion = Buffer.from(created.bytes)
    badVersion.writeUInt16BE(2, 4)

    expect(() => parseContainerHeader(badVersion)).toThrowError(
      expect.objectContaining({ code: 'E_UNSUPPORTED_VERSION' })
    )
  })
})

describe('payload 迁移', () => {
  it('旧版本 payload 自动迁移并返回 migration 元数据', async () => {
    const { created, payload } = await createTestContainer()
    const legacy = { ...payload, schemaVersion: 1 }
    const bytes = sealRawPayload(legacy, created.dek, created.header)

    registerMigration(1, (input) => ({ ...(input as object), schemaVersion: 2 }))
    try {
      const unlocked = await unlockVaultContainer(bytes, PASSWORD)
      expect(unlocked.migration).toEqual({ performed: true, fromVersion: 1, toVersion: 5 })
      expect(unlocked.payload.schemaVersion).toBe(5)
      expect(unlocked.payload.vault.id).toBe(created.header.vaultId)
    } finally {
      resetMigrationsForTests()
      created.dek.fill(0)
    }
  })

  it('当前版本不迁移', async () => {
    const { created } = await createTestContainer()
    try {
      const unlocked = await unlockVaultContainer(created.bytes, PASSWORD)
      expect(unlocked.migration.performed).toBe(false)
      expect(unlocked.migration.fromVersion).toBe(5)
    } finally {
      created.dek.fill(0)
    }
  })
})

describe('篡改与损坏检测', () => {
  it('修改 payload 任意字节导致认证失败', async () => {
    const { created } = await createTestContainer()
    const tampered = Buffer.from(created.bytes)
    tampered[tampered.length - 1] ^= 0xff
    await expect(unlockVaultContainer(tampered, PASSWORD)).rejects.toMatchObject({
      code: 'E_BAD_PASSWORD_OR_CORRUPT'
    })
  })

  it('修改 Header KDF 参数导致解包失败', async () => {
    const { created } = await createTestContainer()
    const parsed = parseContainer(created.bytes)
    const tamperedHeader = { ...parsed.header, kdf: { ...parsed.header.kdf, n: 32768 } }
    const tampered = rebuildWithHeader(created.bytes, tamperedHeader, parsed.payloadCiphertext)
    await expect(unlockVaultContainer(tampered, PASSWORD)).rejects.toMatchObject({
      code: 'E_BAD_PASSWORD_OR_CORRUPT'
    })
  })

  it('修改 wrappedDek 导致解包失败', async () => {
    const { created } = await createTestContainer()
    const parsed = parseContainer(created.bytes)
    const wrapped = Buffer.from(parsed.header.wrappedDek.data, 'base64')
    wrapped[0] ^= 0xff
    const tamperedHeader = {
      ...parsed.header,
      wrappedDek: { ...parsed.header.wrappedDek, data: wrapped.toString('base64') }
    }
    const tampered = rebuildWithHeader(created.bytes, tamperedHeader, parsed.payloadCiphertext)
    await expect(unlockVaultContainer(tampered, PASSWORD)).rejects.toMatchObject({
      code: 'E_BAD_PASSWORD_OR_CORRUPT'
    })
  })

  it('拒绝损坏 Magic、过高版本与超长 Header', async () => {
    const { created } = await createTestContainer()

    const badMagic = Buffer.from(created.bytes)
    badMagic.write('XXXX', 0, 'ascii')
    expect(() => parseContainer(badMagic)).toThrowError(
      expect.objectContaining({ code: 'E_FILE_CORRUPT' })
    )

    const badVersion = Buffer.from(created.bytes)
    badVersion.writeUInt16BE(2, 4)
    expect(() => parseContainer(badVersion)).toThrowError(
      expect.objectContaining({ code: 'E_UNSUPPORTED_VERSION' })
    )

    const badHeaderLength = Buffer.from(created.bytes)
    badHeaderLength.writeUInt32BE(65_537, 6)
    expect(() => parseContainer(badHeaderLength)).toThrowError(
      expect.objectContaining({ code: 'E_FILE_CORRUPT' })
    )
  })

  it('payload 的 vaultId 与 Header 不一致时拒绝', async () => {
    const vaultId = randomUUID()
    const payload = makePayload(randomUUID())
    const created = await createVaultContainer({
      payload,
      password: PASSWORD,
      appVersion: '0.1.0-test',
      vaultId,
      kdf: FAST_KDF
    })
    await expect(unlockVaultContainer(created.bytes, PASSWORD)).rejects.toMatchObject({
      code: 'E_FILE_CORRUPT'
    })
  })
})
