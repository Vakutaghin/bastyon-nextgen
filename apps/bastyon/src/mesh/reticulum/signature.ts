import type { RnsEvent } from './rns-api'

export function lxmfSignature(event: Extract<RnsEvent, { kind: 'message' }>) {
  if (event.signature === 'unknown' && event.signed === false) return 'unknown'
  if (event.signed === true && (event.signature === undefined || event.signature === 'verified')) {
    return 'verified'
  }
  return 'invalid'
}

// Отдельный ключ диалога не совпадает ни с одним адресом маршрута (hex).
export function unverifiedId(directId: string): string {
  return directId.replace(':u:', ':u:unverified-')
}
