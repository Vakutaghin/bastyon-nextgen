import { onScopeDispose, ref, shallowRef, watch } from 'vue'
import { t } from '@/i18n'
import { appToast } from '@/services/toast/app-toast'
import { useMessengerStore } from '../store'
import { supportAddress } from '../lib/support-account'
import { collectSupportReport, reportJson } from '../lib/support-report-data'

export const CONSENT_ITEMS = ['app', 'system', 'settings', 'network', 'errors', 'sync'] as const

export function useSupportReport(chatId: () => string) {
  const store = useMessengerStore()
  const open = ref(false)
  const sending = ref(false)
  const report = shallowRef<{ room: string; json: string; file: File }>()
  let generation = 0

  function reset() {
    generation++
    open.value = false
    report.value = undefined
  }
  watch(chatId, reset, { flush: 'sync' })
  onScopeDispose(reset)

  async function openConsent() {
    if (open.value || sending.value) return
    const room = chatId()
    const current = ++generation
    open.value = true
    try {
      const now = new Date()
      const data = await collectSupportReport(now)
      if (generation !== current) return
      // Один снимок для предпросмотра и вложения. В имени нет данных аккаунта.
      const json = reportJson(data)
      const name = `bastyon-report-${now.toISOString().slice(0, 19).replace(/:/g, '-')}Z.json`
      const file = new File([json], name, { type: 'application/json' })
      report.value = { room, json, file }
    } catch {
      if (generation !== current) return
      reset()
      appToast.error({ message: t('messenger.supportReport.collectFailed') })
    }
  }

  function close() {
    if (!sending.value) reset()
  }

  async function send() {
    const snapshot = report.value
    if (!snapshot || sending.value || !open.value) return
    const { room, file } = snapshot
    if (
      room !== store.activeChatId ||
      !supportAddress.value ||
      store.getDirectPartnerAddress(room) !== supportAddress.value ||
      store.activeMeshRoute?.viaMesh ||
      store.activeMeshRoute?.blocked
    ) {
      reset()
      appToast.error({ message: t('messenger.notSent') })
      return
    }
    sending.value = true
    try {
      // При сетевой ошибке файл остаётся в чате с обычной кнопкой повтора.
      await store.sendFile(room, file, { directOnly: true })
      reset()
    } catch {
      appToast.error({ message: t('messenger.notSent') })
    } finally {
      sending.value = false
    }
  }

  return { open, sending, report, openConsent, close, send }
}
