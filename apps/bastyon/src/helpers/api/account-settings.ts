/**
 * Настройки аккаунта (accSet, RPC `getaccountsetting`): обложка, закреплённый
 * пост, цена платной подписки. Нода отдаёт их JSON-строкой; у аккаунта без
 * настроек — пустая строка.
 */

import { getByPRC } from './request'
import { rpcEndpoints } from '@nextgen/pocketnet/network'

export interface AccountSettings {
  /** Цена платной подписки, PKOIN в месяц (0 — не задана, -1 — отключена). */
  paidsubscription?: number | string
  /** Обложка профиля. */
  cover?: string
  /** Закреплённый пост. */
  pin?: string
  [key: string]: unknown
}

function decodeSettings(raw: unknown): AccountSettings | null {
  if (
    raw &&
    typeof raw === 'object' &&
    (('error' in raw && raw.error) || ('result' in raw && raw.result === 'error'))
  )
    return null
  let value: unknown =
    raw && typeof raw === 'object' && 'data' in raw ? (raw as { data?: unknown }).data : raw
  if (typeof value === 'string') {
    if (!value.trim()) return {}
    try {
      value = JSON.parse(value)
    } catch {
      return null
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as AccountSettings)
    : null
}

/** Мягкий разбор для отображения. Для записи accSet нужен проверенный ответ ноды. */
export function parseAccountSettings(raw: unknown): AccountSettings {
  return decodeSettings(raw) ?? {}
}

/** Настройки аккаунта по адресу. Ошибку сети бросает — вызывающий решает, что показать. */
export async function fetchAccountSettings(address: string): Promise<AccountSettings> {
  const response = await getByPRC({
    method: rpcEndpoints.getAccountSetting,
    parameters: [address],
    options: { auth: false },
  })
  const settings = decodeSettings(response)
  if (!settings) throw new Error('Invalid getaccountsetting response')
  return settings
}

/**
 * Цена платной подписки как есть: PKOIN в месяц, 0 — не назначена, меньше
 * нуля — автор подписку отключил (так пишет старый клиент: -1).
 */
export function paidSubscriptionValue(settings: AccountSettings): number {
  const price = Number(settings.paidsubscription ?? 0)
  return Number.isFinite(price) ? price : 0
}

/** Цена платной подписки; 0 — автор её не назначил (как `getcondition` старого клиента). */
export function paidSubscriptionPrice(settings: AccountSettings): number {
  const price = Number(settings.paidsubscription ?? 0)
  return Number.isFinite(price) && price > 0 ? price : 0
}
