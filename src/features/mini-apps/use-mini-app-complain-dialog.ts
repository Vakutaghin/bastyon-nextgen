import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { appToast } from '@/services/toast/app-toast'
import { appFetch } from '@/helpers/api/fetch-strategies'
import { sendMiniAppComplaint, type ComplaintReasonId } from '@/mini-apps/core/miniapp-complaint'
import {
  complainRequest,
  resolveComplainDialog,
} from '@/mini-apps/dialogs/complain-dialog-controller'

declare const __APP_VERSION__: string

export function useMiniAppComplainDialog() {
  /** Все шесть причин прежнего клиента, включая «Нарушение авторских прав». */
  const REASONS: ComplaintReasonId[] = [1, 2, 3, 4, 5, 6]
  const CSAM: ComplaintReasonId = 2

  const { t, locale } = useI18n()
  const request = complainRequest.value
  const selected = ref<ComplaintReasonId | null>(null)
  const sending = ref(false)
  const error = ref('')

  async function send(): Promise<void> {
    if (!request || selected.value === null || sending.value) return
    sending.value = true
    error.value = ''
    try {
      await sendMiniAppComplaint(
        {
          entity: request.entity,
          reason: selected.value,
          language: locale.value,
          appVersion: __APP_VERSION__,
        },
        { fetch: (url, init) => appFetch(url, init) }
      )
      if (complainRequest.value !== request) return
      appToast.success({ message: t('report.sentToast') })
      resolveComplainDialog(true)
    } catch (e) {
      console.warn('[mini-apps] complaint not sent', e)
      error.value = t('miniapps.complainFailed')
    } finally {
      sending.value = false
    }
  }

  function close(): void {
    if (!sending.value) resolveComplainDialog(false)
  }
  return { REASONS, CSAM, t, request, selected, sending, error, send, close }
}
