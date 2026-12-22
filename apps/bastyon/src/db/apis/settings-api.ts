import { db, withDb } from '../database'
import { setTimestamps } from '../utils'
import type { AppSettings } from '../types'

/**
 * API для работы с настройками приложения
 */
export const settingsAPI = {
  /**
   * Сохранить настройку
   */
  async set(key: string, value: unknown, mode?: 'required'): Promise<string> {
    const setting = setTimestamps<AppSettings>({ key, value }, true)
    // Настройки переживут отсутствие базы: вызов не должен бросать (S61).
    const saved = await withDb(null, () => db.settings.put(setting))
    // Черновик должен пережить смену дизайна. Для него пропуск записи критичен.
    if (saved === null && mode === 'required') throw new Error('Settings write failed')
    return saved ?? key
  },

  /**
   * Получить настройку
   */
  async get(key: string): Promise<unknown> {
    return withDb<unknown>(undefined, async () => (await db.settings.get(key))?.value)
  },

  /** Удалить настройку целиком (не оставляя записи с `undefined`). */
  async remove(key: string, mode?: 'required'): Promise<void> {
    const removed = await withDb(false, async () => {
      await db.settings.delete(key)
      return true
    })
    if (!removed && mode === 'required') throw new Error('Settings removal failed')
  },

  /** Удалить все настройки, чей ключ начинается с `prefix`. */
  async removeByPrefix(prefix: string): Promise<void> {
    await withDb(undefined, async () => {
      await db.settings.where('key').startsWith(prefix).delete()
    })
  },
}
