import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bcp47 } from '@/i18n'
import { useReleaseDownloads } from '@/composables/use-release-downloads'
import { useAppUpdate } from '@/composables/use-app-update'
// Номер версии и кнопка «проверить обновления». Найденную версию предлагает
// окно обновления (update-modal), а «последняя версия» и «не удалось» на пару
// секунд встают на место номера.

/** Сколько держится ответ проверки, прежде чем вернётся номер версии. */
const FLASH_MS = 4000

export function useVersionBadge() {
  let disposed = false
  const { t, locale } = useI18n()
  const { data: downloads } = useReleaseDownloads()
  const downloadLabel = computed(() => {
    const total = downloads.value?.total
    if (total === undefined) return ''
    return t('update.downloads', { formatted: total.toLocaleString(bcp47(locale.value)) }, total)
  })
  const { available, hasUpdate, checking, failed, currentVersion, check } = useAppUpdate()

  const version = `v${currentVersion}`

  const flash = ref<'upToDate' | 'failed' | null>(null)
  let flashTimer: ReturnType<typeof setTimeout> | null = null

  function clearFlash(): void {
    if (flashTimer) clearTimeout(flashTimer)
    flashTimer = null
    flash.value = null
  }

  function showFlash(kind: 'upToDate' | 'failed'): void {
    clearFlash()
    flash.value = kind
    flashTimer = setTimeout(clearFlash, FLASH_MS)
  }

  /** Что сказать вместо номера версии; пусто — показывать номер. */
  const status = computed<string>(() => {
    if (checking.value) return t('update.checking')
    if (flash.value === 'upToDate') return t('update.upToDate')
    if (flash.value === 'failed') return t('update.failed')
    if (hasUpdate.value && available.value) {
      return t('update.newVersion', { version: available.value.tag })
    }
    return ''
  })

  const tone = computed<string>(() => {
    if (checking.value) return ''
    if (flash.value === 'upToDate') return 'success'
    if (flash.value === 'failed') return 'warning'
    return hasUpdate.value ? 'accent' : ''
  })

  async function onCheck(): Promise<void> {
    clearFlash()
    const release = await check({ offerSkipped: true })
    if (disposed || release) return
    showFlash(failed.value ? 'failed' : 'upToDate')
  }

  onBeforeUnmount(() => {
    disposed = true
    clearFlash()
  })
  return { version, status, checking, tone, flash, hasUpdate, onCheck, downloadLabel }
}
