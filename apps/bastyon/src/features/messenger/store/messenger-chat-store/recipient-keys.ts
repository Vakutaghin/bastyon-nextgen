/**
 * У получателя нет опубликованных ключей (`profile.k`), поэтому зашифровать для
 * него нечего. Раньше отправка «удавалась», а собеседник видел вечное
 * `*** Encrypted ***` — сообщение было зашифровано только для отправителя (S39).
 */
export class RecipientKeysMissingError extends Error {
  constructor(public readonly recipients: string[]) {
    super('recipient_keys_missing')
    this.name = 'RecipientKeysMissingError'
  }
}

/**
 * Профиль собеседника с ключами не загрузился: нода не ответила. Опубликованы ли
 * ключи, неизвестно — повтор позже может пройти. Раньше это выдавалось за «нет
 * ключей», и человек просил собеседника зайти в приложение зря.
 */
export class RecipientProfilesUnavailableError extends Error {
  constructor(public readonly recipients: string[]) {
    super('recipient_profiles_unavailable')
    this.name = 'RecipientProfilesUnavailableError'
  }
}

/**
 * Проверяет, что у собеседника в личном чате есть ключи для шифрования.
 * `collectPcryptoUsers` молча пропускает тех, у кого в профиле нет `k`, и
 * сообщение уходило зашифрованным только для отправителя (S39). Профиль, который
 * не загрузился, — другая ошибка: ключи могут быть, нода не ответила.
 *
 * Только для личных чатов: в группе прежний клиент шифрует для тех, у кого
 * ключи есть, и отправку не останавливает (запрет `cantchat` у него тоже
 * только для личных).
 */
export function assertRecipientsHaveKeys(
  memberIds: string[],
  users: { id: string; keys?: unknown[] }[],
  isUnresolved: (memberId: string) => boolean
): void {
  const withKeys = new Set(users.filter((u) => u.keys?.length === 12).map((u) => u.id))
  const missing = memberIds.filter((id) => !withKeys.has(id))
  if (missing.length === 0) return
  const unresolved = missing.filter(isUnresolved)
  if (unresolved.length > 0) throw new RecipientProfilesUnavailableError(unresolved)
  throw new RecipientKeysMissingError(missing)
}
