/**
 * Создание и отправка userInfo действия для регистрации пользователя
 */

import { MESSENGER_KEY_COUNT } from '../account/paths'
export interface DonationAddress {
  currency: string
  address: string
}

export interface UserInfoData {
  name: string
  about?: string
  site?: string
  language?: string
  image?: string
  /** Адреса для пожертвований (`b`): `{ currency, address }`, см. helpers/profile/donation-addresses. */
  addresses?: DonationAddress[]
  ref?: string
  keys?: string[]
  email?: string
}

/**
 * Сериализует userInfo данные в строку (как в старом приложении)
 */
export function serializeUserInfo(userInfo: UserInfoData): string {
  const name = userInfo.name || ''
  const site = userInfo.site || ''
  const language = userInfo.language || ''
  const about = userInfo.about || ''
  const image = userInfo.image || ''
  const addresses = JSON.stringify(userInfo.addresses || [])
  const ref = userInfo.ref || ''
  const keys = (userInfo.keys || []).join(',')

  return name + site + language + about + image + addresses + ref + keys
}

// AccountUserConsensus limits the sum of UTF-8 field sizes (User::PayloadSize).
const PROFILE_PAYLOAD_BYTES = 2000
const encoder = new TextEncoder()

export function profileBytesRemaining(serialized: string): number {
  return PROFILE_PAYLOAD_BYTES - encoder.encode(serialized).length
}

/** The form knows the key count before signing: 66 hex digits per key, comma-separated. */
export function profileDraftBytesRemaining(fields: Omit<UserInfoData, 'keys'>): number {
  const publicKeyBytes = MESSENGER_KEY_COUNT * 66 + (MESSENGER_KEY_COUNT - 1)
  return profileBytesRemaining(serializeUserInfo(fields)) - publicKeyBytes
}

/**
 * Экспортирует userInfo данные в формат для транзакции
 */
export function exportUserInfo(
  userInfo: UserInfoData,
  extended?: false
): Record<'n' | 'a' | 's' | 'l' | 'i' | 'b' | 'r' | 'k', string>
export function exportUserInfo(userInfo: UserInfoData, extended: boolean): Record<string, unknown>
export function exportUserInfo(
  userInfo: UserInfoData,
  extended: boolean = false
): Record<string, unknown> {
  if (extended) {
    return {
      type: 'userInfo',
      name: userInfo.name,
      about: userInfo.about || '',
      site: userInfo.site || '',
      language: userInfo.language || '',
      image: userInfo.image || '',
      addresses: JSON.stringify(userInfo.addresses || []),
      ref: userInfo.ref || '',
      keys: (userInfo.keys || []).join(','),
    }
  }

  return {
    n: userInfo.name,
    a: userInfo.about || '',
    s: userInfo.site || '',
    l: userInfo.language || '',
    i: userInfo.image || '',
    b: JSON.stringify(userInfo.addresses || []),
    r: userInfo.ref || '',
    k: (userInfo.keys || []).join(','),
  }
}

/** Имя занято (18) или слишком длинное (19): коды консенсуса ноды. */
const FATAL_REJECT_CODES = new Set([18, 19])

/** Эвристика «фатальной» ошибки ноды: после неё ретраить бессмысленно. */
export function isFatalRegistrationError(err: unknown): boolean {
  // Отказ ноды приходит как NodeRejectError: текст уже для человека, код — в поле.
  const code = err && typeof err === 'object' ? (err as { code?: unknown }).code : undefined
  if (typeof code === 'number' && FATAL_REJECT_CODES.has(code)) return true
  const msg = err instanceof Error ? err.message : String(err)
  return (
    msg.includes('NicknameLong') ||
    msg.includes('NicknameDouble') ||
    msg.includes('code":19') ||
    msg.includes('code":18') ||
    msg.includes('code: 19') ||
    msg.includes('code: 18')
  )
}
