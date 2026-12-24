// 推导或生成 Chrome 扩展 ID。
//
// Chrome 用 manifest 中 key 字段（SPKI DER 公钥的 base64）推导扩展 ID：
//   sha256(DER) 取前 16 字节，每个十六进制字符映射到 a–p。
//
// 用法：
//   node scripts/extension-id.mjs --generate   生成新密钥对，打印 manifest key 与扩展 ID
//   node scripts/extension-id.mjs              读取 extension/public/manifest.json 的 key，打印扩展 ID
import { Buffer } from 'node:buffer'
import { createHash, generateKeyPairSync } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'

const MANIFEST_PATH = resolve('extension/public/manifest.json')

/**
 * 由 manifest 的 key 字段推导扩展 ID。
 * @param {string} key SPKI DER 公钥的 base64
 * @returns {string} 32 位 a–p 组成的扩展 ID
 */
export function extensionIdFromKey(key) {
  const der = Buffer.from(key, 'base64')
  const hex = createHash('sha256').update(der).digest('hex').slice(0, 32)
  return [...hex].map((char) => String.fromCharCode(97 + Number.parseInt(char, 16))).join('')
}

/**
 * 生成一对新的 RSA-2048 密钥，只保留公钥。
 * @returns {{ key: string, id: string }}
 */
export function generateExtensionKey() {
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const key = publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
  return { key, id: extensionIdFromKey(key) }
}

function main() {
  if (process.argv.includes('--generate')) {
    const { key, id } = generateExtensionKey()
    console.log('manifest key:')
    console.log(key)
    console.log('extension id:')
    console.log(id)
    return
  }

  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
  if (typeof manifest.key !== 'string' || manifest.key.length === 0) {
    console.error(
      'extension/public/manifest.json 缺少 key 字段，先运行 node scripts/extension-id.mjs --generate'
    )
    process.exit(1)
  }
  console.log(extensionIdFromKey(manifest.key))
}

main()
