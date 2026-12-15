import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { bcp47 } from '@/i18n'
import { appToast } from '@/services/toast/app-toast'
import { useAppUpdate } from '@/composables/use-app-update'
import { copyText } from '@/helpers/common/clipboard'
export function useUpdatePrompt(automatic = true) {
  const { t, locale } = useI18n()
  const {
    available,
    shouldPrompt,
    currentVersion,
    maybeCheck,
    close,
    skipped,
    openReleasePage,
    canInstall,
    installsWithConfirmation,
    installing,
    installProgress,
    installFailed,
    installNotice,
    install,
  } = useAppUpdate()

  /** «Пропустить эту версию»: окно открыли кнопкой у номера, а версию уже пропускали, — стоит. */
  const skipThis = ref(false)
  watch(
    shouldPrompt,
    (open) => {
      if (open) skipThis.value = skipped.value
    },
    { immediate: true }
  )

  /** Компьютер и Android ставят обновление сами; не вышло — как раньше, страница релиза. */
  const installsItself = computed<boolean>(() => canInstall.value && !installFailed.value)

  const hint = computed<string>(() => {
    if (installFailed.value) return t('update.installFailed')
    if (installNotice.value === 'permission') return t('update.permissionNeeded')
    if (installNotice.value === 'dismissed') return t('update.installDismissed')
    if (!canInstall.value) return t('update.downloadHint')
    return t(installsWithConfirmation ? 'update.installHintAndroid' : 'update.installHint')
  })

  const progressPercent = computed<number>(() =>
    Math.round((installProgress.value?.fraction ?? 0) * 100)
  )

  const progressLabel = computed<string>(() => {
    const progress = installProgress.value
    if (progress?.phase === 'install') {
      // Android ставит сам системный установщик — ждём подтверждения человека.
      return t(installsWithConfirmation ? 'update.confirmInstall' : 'update.installing')
    }
    if (progress?.fraction == null) return t('update.downloadingNoSize')
    const percent = new Intl.NumberFormat(bcp47(locale.value), { style: 'percent' }).format(
      progress.fraction
    )
    return t('update.downloading', { percent })
  })

  const publishedLabel = computed<string>(() => {
    const iso = available.value?.publishedAt
    if (!iso) return ''
    const date = new Date(iso)
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(bcp47(locale.value))
  })

  function onLater(): void {
    void close(skipThis.value)
  }

  function onOpenChange(value: boolean): void {
    if (!value && !installing.value) onLater()
  }

  async function onInstall(): Promise<void> {
    // Удалось — приложение перезапускается; нет — окно предложит страницу релиза.
    await install()
  }

  async function onDownload(): Promise<void> {
    // Закрываем сразу: страница релиза открывается снаружи, и возвращаться
    // пользователю в висящую модалку незачем.
    const url = available.value?.pageUrl
    void close(skipThis.value)
    if ((await openReleasePage()) || !url) return
    // Браузер не открылся (на компьютере до 0.9.3 — всегда): ссылка в буфер и
    // на экран, а не молча закрытое окно.
    const copied = await copyText(url)
    appToast.error({
      message: t(copied ? 'update.openFailed' : 'update.openFailedManual', { url }),
      duration: 15,
    })
  }

  onMounted(() => {
    if (automatic) void maybeCheck()
  })
  return {
    t,
    shouldPrompt,
    available,
    currentVersion,
    publishedLabel,
    installing,
    progressPercent,
    progressLabel,
    hint,
    skipThis,
    onLater,
    installsItself,
    onInstall,
    onDownload,
    onOpenChange,
  }
}
