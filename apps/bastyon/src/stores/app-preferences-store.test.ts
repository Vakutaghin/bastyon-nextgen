import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const store = vi.hoisted(() => new Map<string, unknown>())
const clearAllDecrypted = vi.hoisted(() => vi.fn(async () => {}))

vi.mock('@/db/apis/settings-api', () => ({
  settingsAPI: {
    get: async (key: string) => store.get(key) ?? undefined,
    set: async (key: string, value: unknown) => {
      store.set(key, value)
      return key
    },
  },
}))

vi.mock('@/db/apis/decrypted-messages-api', () => ({ clearAllDecrypted }))

import {
  APP_PREFERENCES_KEY,
  DEFAULT_APP_PREFERENCES,
  useAppPreferencesStore,
} from './app-preferences-store'

describe('app-preferences-store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    store.clear()
    clearAllDecrypted.mockClear()
  })

  it('без сохранённых значений отдаёт дефолты', async () => {
    const prefs = useAppPreferencesStore()
    await prefs.load()
    expect(prefs.animations).toBe(true)
    expect(prefs.videoAutoplay).toBe(false)
    expect(prefs.showVideoSource).toBe(false)
    expect(prefs.alwaysShowVideoControls).toBe(false)
    expect(prefs.commentsOrder).toBe('newest')
    expect(prefs.uiScale).toBe(100)
  })

  it('сохраняет и читает изменённое значение', async () => {
    const prefs = useAppPreferencesStore()
    await prefs.load()
    await prefs.set('animations', false)
    await prefs.set('alwaysShowVideoControls', true)
    expect(store.get(APP_PREFERENCES_KEY)).toMatchObject({ animations: false })

    setActivePinia(createPinia())
    const again = useAppPreferencesStore()
    await again.load()
    expect(again.animations).toBe(false)
    expect(again.alwaysShowVideoControls).toBe(true)
  })

  it('выключенный прежде «Мессенджер» прячет только круглую кнопку чата', async () => {
    store.set(APP_PREFERENCES_KEY, { messengerEnabled: false })
    const prefs = useAppPreferencesStore()
    await prefs.load()
    expect(prefs.chatButton).toBe(false)

    // Новая настройка главнее старой.
    store.set(APP_PREFERENCES_KEY, { messengerEnabled: false, chatButton: true })
    await prefs.load()
    expect(prefs.chatButton).toBe(true)

    await prefs.set('chatButton', false)
    expect(store.get(APP_PREFERENCES_KEY)).not.toHaveProperty('messengerEnabled')
  })

  it('чинит мусор в хранилище до дефолтов', async () => {
    store.set(APP_PREFERENCES_KEY, {
      animations: 'да',
      showVideoSource: 'false',
      alwaysShowVideoControls: 'true',
      commentsOrder: 'самые лучшие',
      uiScale: 4242,
      embeddedVideo: false,
    })
    const prefs = useAppPreferencesStore()
    await prefs.load()
    expect(prefs.animations).toBe(DEFAULT_APP_PREFERENCES.animations)
    expect(prefs.showVideoSource).toBe(false)
    expect(prefs.alwaysShowVideoControls).toBe(false)
    expect(prefs.commentsOrder).toBe(DEFAULT_APP_PREFERENCES.commentsOrder)
    expect(prefs.uiScale).toBe(DEFAULT_APP_PREFERENCES.uiScale)
    // Валидное значение рядом с мусором сохраняется.
    expect(prefs.embeddedVideo).toBe(false)
  })

  it('принимает только известные масштабы', async () => {
    const prefs = useAppPreferencesStore()
    await prefs.load()
    await prefs.set('uiScale', 125)
    setActivePinia(createPinia())
    const again = useAppPreferencesStore()
    await again.load()
    expect(again.uiScale).toBe(125)
  })

  it('повышенная контрастность выключена по умолчанию и помнится после перезапуска', async () => {
    const prefs = useAppPreferencesStore()
    await prefs.load()
    expect(prefs.highContrast).toBe(false)
    await prefs.set('highContrast', true)
    setActivePinia(createPinia())
    const again = useAppPreferencesStore()
    await again.load()
    expect(again.highContrast).toBe(true)
  })

  it('не роняется, если база отдала null', async () => {
    store.set(APP_PREFERENCES_KEY, null)
    const prefs = useAppPreferencesStore()
    await prefs.load()
    expect(prefs.loaded).toBe(true)
    expect(prefs.commentsOrder).toBe('newest')
  })

  it('расшифровки хранятся по умолчанию; выключили — при загрузке остатки стираются', async () => {
    const prefs = useAppPreferencesStore()
    await prefs.load()
    expect(prefs.storeDecryptedMessages).toBe(true)
    expect(clearAllDecrypted).not.toHaveBeenCalled()

    await prefs.set('storeDecryptedMessages', false)
    setActivePinia(createPinia())
    const again = useAppPreferencesStore()
    await again.load()
    expect(again.storeDecryptedMessages).toBe(false)
    expect(clearAllDecrypted).toHaveBeenCalledTimes(1)
  })
})
