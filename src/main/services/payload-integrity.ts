import { createHash } from 'node:crypto'
import { base64ToBytes, inspectImageBytes } from '@shared/images'
import { validatePayloadConsistency } from '@shared/payload-integrity'
import type { VaultPayload } from '@shared/types/vault'
import { VaultError } from './errors'

export function verifyPayloadImages(payload: VaultPayload): boolean {
  return Object.values(payload.images).every((image) => {
    const bytes = base64ToBytes(image.data)
    if (!bytes) return false
    if (bytes.byteLength !== image.size) return false

    const hash = createHash('sha256').update(bytes).digest('hex')
    if (hash !== image.id || hash !== image.sha256) return false

    const inspection = inspectImageBytes(bytes, image.mime)
    if (!inspection.ok) return false
    return inspection.mime === image.mime && inspection.size === image.size
  })
}

export function assertPayloadIntegrity(payload: VaultPayload): void {
  if (!validatePayloadConsistency(payload)) throw new VaultError('E_INVALID_PAYLOAD')
  if (!verifyPayloadImages(payload)) throw new VaultError('E_INVALID_PAYLOAD')
}
