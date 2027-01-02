import { onScopeDispose, ref, shallowRef, watch } from 'vue'
import { t } from '@/i18n'
import { appToast } from '@/services/toast/app-toast'
import { useMessengerStore } from '../store'
import { confirmedSupportAddress, supportAddress } from '../lib/support-account'
import { collectSupportReport, reportJson } from '../lib/support-report-data'

export const CONSENT_ITEMS = ['app', 'network', 'errors'] as const

export function useSupportReport(chatId: () => string) {
  const store = useMessengerStore()
  const open = ref(false)
  const sending = ref(false)
  const checking = ref(false)
  let probe: AbortController | undefined
  const report = shallowRef<{ room: string; json: string; file: File }>()
  let generation = 0

  function reset() {
    generation++
    probe?.abort()
    probe = undefined
    checking.value = false
    open.value = false
    report.value = undefined
  }
  watch(chatId, reset, { flush: 'sync' })
  onScopeDispose(reset)

  function openConsent() {
    if (open.value || sending.value) return
    open.value = true
    void collect()
  }

  function checkNetwork() {
    if (!open.value || !report.value || sending.value || checking.value) return
    probe = new AbortController()
    checking.value = true
    void collect(probe.signal)
  }

  async function collect(signal?: AbortSignal) {
    const room = chatId()
    const current = ++generation
    report.value = undefined
    try {
      const data = await collectSupportReport(new Date(), signal)
      if (generation !== current) return
      // Один снимок для предпросмотра и вложения. В имени нет данных аккаунта.
      const json = reportJson(data)
      const name = 'bastyon-report-v2.json'
      const file = new File([json], name, { type: 'application/json', lastModified: 0 })
      report.value = { room, json, file }
      checking.value = false
      probe = undefined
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
    const current = generation
    sending.value = true
    try {
      const recipient = await confirmedSupportAddress()
      if (current !== generation) return
      if (
        !recipient ||
        recipient !== supportAddress.value ||
        room !== store.activeChatId ||
        store.getDirectPartnerAddress(room) !== recipient ||
        store.activeMeshRoute?.viaMesh ||
        store.activeMeshRoute?.blocked
      ) {
        reset()
        appToast.error({ message: t('messenger.notSent') })
        return
      }
      await store.sendFile(room, file, { directOnly: true, expectedRecipient: recipient })
      if (current === generation) reset()
    } catch {
      if (current === generation) appToast.error({ message: t('messenger.notSent') })
    } finally {
      sending.value = false
    }
  }

  return { open, sending, checking, report, openConsent, checkNetwork, close, send }
}
