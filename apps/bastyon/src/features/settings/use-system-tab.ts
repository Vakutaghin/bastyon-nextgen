import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { appToast } from '@/services/toast/app-toast'
import { cacheAPI } from '@/db/apis/cache-api'
import { clearAllDecrypted } from '@/db/apis/decrypted-messages-api'
import { isTauri } from '@/helpers/common/runtime-environment'
import { formatFileSize } from '@/helpers/common/format-file-size'
import { isAutostartEnabled, setAutostart } from '@/composables/use-autostart'
import {
  getDesktopPrefs,
  setDesktopPrefs,
  type DesktopPrefs,
  type DesktopPrefsView,
} from '@/composables/use-desktop-prefs'
import { UI_SCALES, useAppPreferencesStore } from '@/stores/app-preferences-store'
import {
  IPFS_CACHE_LIMITS,
  WEB_CACHE_LIMITS,
  formatLimit,
  useStorageStore,
  type CacheKind,
} from '@/stores/storage-store'
import { directAvailable } from '@/helpers/api/direct-nodes/connection-route'
import type { DialogOptions } from '@/services/dialog-types'
export function useSystemTab(ask: (options: DialogOptions) => void) {
  const { t } = useI18n()
  const prefs = useAppPreferencesStore()
  const isDesktop = isTauri()

  const clearing = ref(false)
  const autostartBusy = ref(false)

  // Крестик окна и значок в строке меню — у Rust; до ответа строк нет.
  const windowPrefs = ref<DesktopPrefsView | null>(null)
  const windowPrefsBusy = ref(false)
  const CLOSE_OPTIONS = [
    { toTray: true, labelKey: 'settings.system.closeToTray' },
    { toTray: false, labelKey: 'settings.system.closeQuit' },
  ] as const

  async function saveWindowPrefs(change: Partial<DesktopPrefs>): Promise<void> {
    const current = windowPrefs.value
    if (!current || windowPrefsBusy.value) return
    windowPrefsBusy.value = true
    try {
      const saved = await setDesktopPrefs({
        closeToTray: change.closeToTray ?? current.closeToTray,
        menuBarIcon: change.menuBarIcon ?? current.menuBarIcon,
      })
      if (saved) windowPrefs.value = saved
      else appToast.error({ message: t('settings.system.windowPrefsFailed') })
    } finally {
      windowPrefsBusy.value = false
    }
  }

  const storage = useStorageStore()
  const usage = computed(() => storage.usage)

  interface CacheRowView {
    kind: CacheKind
    title: string
    hint: string
    used: number
    limit: number
    limits: readonly number[]
  }

  /** Веб-кэш есть всегда, кэш IPFS — когда модуль установлен. */
  const cacheRows = computed<CacheRowView[]>(() => {
    const u = usage.value
    if (!u) return []
    const rows: CacheRowView[] = [
      {
        kind: 'web',
        title: t('settings.system.webCache'),
        hint: t('settings.system.webCacheHint'),
        used: u.webCache,
        limit: u.limits.web,
        limits: WEB_CACHE_LIMITS,
      },
    ]
    if (u.ipfsCache !== null) {
      rows.push({
        kind: 'ipfs',
        title: t('settings.system.ipfsCache'),
        hint: t('settings.system.ipfsCacheHint'),
        used: u.ipfsCache,
        limit: u.limits.ipfs,
        limits: IPFS_CACHE_LIMITS,
      })
    }
    return rows
  })

  async function onClearKind(kind: CacheKind): Promise<void> {
    if (await storage.clear(kind)) appToast.success({ message: t('settings.system.cacheCleared') })
    else appToast.error({ message: t('settings.system.cacheClearFailed') })
  }

  /** Выключили — стираем уже сохранённое: настройка про то, что лежит на диске. */
  async function onStoreDecrypted(checked: boolean): Promise<void> {
    const store = Boolean(checked)
    await prefs.set('storeDecryptedMessages', store)
    if (!store) {
      await clearAllDecrypted()
      appToast.success({ message: t('settings.system.storeDecryptedErased') })
    }
  }

  function onAnimations(checked: boolean): void {
    void prefs.set('animations', Boolean(checked))
  }

  async function onScale(scale: number): Promise<void> {
    await prefs.set('uiScale', scale)
  }

  /**
   * Автозапуск живёт в системе, а не у нас: сначала просим ОС, и только если она
   * согласилась — запоминаем. Иначе тумблер врал бы о состоянии системы.
   */
  function onAutostart(checked: boolean): void {
    void applyAutostart(Boolean(checked))
  }

  // Автозапуск могли выключить в настройках системы, минуя приложение: при
  // открытии вкладки сверяем тумблер с тем, что на самом деле записано в ОС.
  onMounted(async () => {
    if (!isDesktop) return
    void storage.refresh()
    void getDesktopPrefs().then((view) => (windowPrefs.value = view))
    const actual = await isAutostartEnabled()
    if (actual !== prefs.autostart) await prefs.set('autostart', actual)
  })

  async function applyAutostart(checked: boolean): Promise<void> {
    autostartBusy.value = true
    try {
      const applied = await setAutostart(checked)
      if (!applied) {
        appToast.error({ message: t('settings.system.autostartFailed') })
        return
      }
      await prefs.set('autostart', checked)
    } finally {
      autostartBusy.value = false
    }
  }

  function onClearCache(): void {
    ask({
      title: t('settings.system.clearConfirmTitle'),
      content: t('settings.system.clearConfirmText'),
      okText: t('settings.system.clearButton'),
      danger: true,
      cancelText: t('settings.system.cancel'),
      centered: true,
      onOk: async () => {
        clearing.value = true
        try {
          const { removed } = await cacheAPI.clear()
          appToast.success({ message: t('settings.system.cleared', { count: removed }) })
        } finally {
          clearing.value = false
        }
      },
    })
  }
  return {
    t,
    prefs,
    isDesktop,
    clearing,
    autostartBusy,
    windowPrefs,
    windowPrefsBusy,
    CLOSE_OPTIONS,
    saveWindowPrefs,
    storage,
    usage,
    cacheRows,
    onClearKind,
    onStoreDecrypted,
    onAnimations,
    onScale,
    onAutostart,
    onClearCache,
    formatFileSize,
    UI_SCALES,
    directAvailable,
    formatLimit,
  }
}
