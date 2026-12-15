import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { isCapacitor, isTauri } from '@/helpers/common/runtime-environment'
import { useAppUpdate } from '@/composables/use-app-update'
declare const __APP_VERSION__: string
export function useWhatsNewTab() {
  const { t } = useI18n()

  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev'
  const platformLabel = computed(() =>
    t(
      isTauri()
        ? 'settings.about.desktop'
        : isCapacitor()
          ? 'settings.about.mobile'
          : 'settings.about.browser'
    )
  )

  // Состояние общее с окном обновления: найденная версия сразу предлагается.
  const { available, checking, failed, checked, check } = useAppUpdate()

  const updateStatus = computed(() => {
    if (checking.value) return t('update.checking')
    if (failed.value) return t('update.failed')
    if (available.value) return t('update.newVersion', { version: available.value.tag })
    if (checked.value) return t('update.upToDate')
    return t('settings.about.notChecked')
  })
  return { t, appVersion, platformLabel, checking, check, updateStatus }
}
