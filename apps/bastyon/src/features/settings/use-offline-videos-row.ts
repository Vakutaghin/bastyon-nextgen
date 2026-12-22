import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Capacitor } from '@capacitor/core'
import { formatBytes } from '@/services/offline-video/format-bytes'
import { OFFLINE_QUALITY_CHOICES, useOfflineVideosStore } from '@/stores/offline-videos-store'
import type { DialogOptions } from '@/services/dialog-types'
export function useOfflineVideosRow(ask: (options: DialogOptions) => void) {
  // «Скачанные видео» в «Локальных данных»: сколько занято, качество по
  // умолчанию, «Только по Wi-Fi» (Android) и «Удалить всё» — всё скачанное на
  // устройстве, у всех аккаунтов. Ниже — «Где хранить» (своя папка, карта
  // памяти) и «Новые ролики подписок»: сами качаются на Wi-Fi и сами уходят
  // через неделю.

  const { t, locale } = useI18n()
  const store = useOfflineVideosStore()
  const isAndroid = Capacitor.getPlatform() === 'android'
  const clearing = ref(false)

  onMounted(async () => {
    await store.hydrate()
    await store.refreshUsage()
  })

  const hasAny = computed(() => store.items.size > 0)
  const usageText = computed(() => {
    const used = store.usage?.used ?? 0
    const free = store.usage?.free
    const usedText = formatBytes(used, locale.value)
    return free === null || free === undefined
      ? t('offlineVideo.used', { size: usedText })
      : t('offlineVideo.usedAndFree', { size: usedText, free: formatBytes(free, locale.value) })
  })

  function onClear(): void {
    ask({
      title: t('offlineVideo.removeAllTitle'),
      content: t('offlineVideo.removeAllDeviceText'),
      okText: t('offlineVideo.removeAll'),
      danger: true,
      cancelText: t('settings.system.cancel'),
      centered: true,
      onOk: async () => {
        clearing.value = true
        try {
          await store.clearAll()
          await store.refreshUsage()
        } finally {
          clearing.value = false
        }
      },
    })
  }
  return { t, store, isAndroid, clearing, hasAny, usageText, onClear, OFFLINE_QUALITY_CHOICES }
}
