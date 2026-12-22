import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { Capacitor } from '@capacitor/core'
import { appToast } from '@/services/toast/app-toast'
import { useOfflineVideosStore } from '@/stores/offline-videos-store'
export function useOfflineLocationRow() {
  // «Где хранить» скачанное: на компьютере — своя папка (другой диск), на
  // Android — память телефона или карта памяти. Скачанное переносится, загрузки
  // продолжаются на новом месте; диск или карта не подключены — предупреждение.

  const { t } = useI18n()
  const store = useOfflineVideosStore()
  const isAndroid = Capacitor.getPlatform() === 'android'
  const location = computed(() => store.location)

  onMounted(async () => {
    await store.hydrate()
    await store.refreshLocation()
  })

  const unavailableText = computed(() => {
    const missing = location.value?.unavailable
    if (!missing) return ''
    return typeof missing === 'string'
      ? t('offlineVideo.folderUnavailable', { path: missing })
      : t('offlineVideo.sdUnavailable')
  })

  const movingText = computed(() => {
    const p = store.moving
    if (!p?.total) return t('offlineVideo.movingStart')
    return t('offlineVideo.movingProgress', { done: p.done, total: p.total })
  })

  /** Код ошибки переноса → ключ перевода. */
  const ERRORS: Record<string, string> = {
    no_space: 'noSpace',
    not_writable: 'notWritable',
    inside_current: 'insideCurrent',
    target_busy: 'targetBusy',
    busy: 'busy',
    no_sd: 'noSd',
  }

  async function move(target: string | null): Promise<void> {
    if (store.moving) return
    if (
      isAndroid &&
      target === (location.value?.current ?? 'internal') &&
      !location.value?.unavailable
    )
      return
    try {
      await store.moveTo(target)
      appToast.success({ message: t('offlineVideo.moved') })
    } catch (e) {
      const code = e instanceof Error ? e.message : ''
      if (code === 'moving') return
      appToast.error({ message: t(`offlineVideo.moveError.${ERRORS[code] ?? 'failed'}`) })
    }
  }

  async function chooseFolder(): Promise<void> {
    const { open } = await import('@tauri-apps/plugin-dialog')
    const picked = await open({
      directory: true,
      multiple: false,
      title: t('offlineVideo.chooseFolder'),
    })
    if (typeof picked === 'string' && picked) await move(picked)
  }
  return { t, store, isAndroid, location, unavailableText, movingText, move, chooseFolder }
}
