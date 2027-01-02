import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { connectionRoute } from '@/helpers/api/direct-nodes/connection-route'
import { readSignal } from '@/helpers/api/direct-nodes/connection-state'
import { CONNECTION_MODES as MODES, useConnectionMode } from '@/composables/use-connection-mode'
import { useTorStore } from '@/stores/tor-store'

export function useConnectionModeSection() {
  const { t } = useI18n()
  const tor = useTorStore()
  const { state, torOn, status, setConnectionMode } = useConnectionMode()
  const checking = ref(false)
  const elapsed = ref<number | null>(null)
  const unavailable = ref(false)
  let current: AbortController | undefined
  let network: AbortSignal | undefined
  const canCheck = computed(() => !checking.value && (!torOn.value || tor.isReady))
  const details = computed(() => {
    const parts: string[] = []
    if (torOn.value && !tor.isReady) {
      if (tor.fetchingBridges) return t('header.torStatusFetchingBridges')
      if (tor.status === 'bootstrapping')
        return t('header.torStatusBootstrapping', { pct: tor.bootstrapPct })
      if (tor.status === 'failed') return t('header.torError')
      return t('header.torStatusChecking')
    }
    if (state.reason) parts.push(t('settings.network.' + state.reason))
    if (state.probes)
      parts.push(t('settings.network.nodeProbes', { total: state.probes, n: state.answered }))
    if (state.firstMs !== null) parts.push(t('settings.network.firstReply', { ms: state.firstMs }))
    return parts.join(' ')
  })
  const result = computed(() =>
    checking.value
      ? t('settings.network.statusChecking')
      : unavailable.value
        ? t('settings.network.checkFailed')
        : elapsed.value !== null
          ? t('settings.network.checkOk', { ms: elapsed.value })
          : ''
  )
  function clear() {
    network?.removeEventListener('abort', clear)
    network = undefined
    current?.abort()
    current = undefined
    checking.value = false
    elapsed.value = null
    unavailable.value = false
  }
  async function check() {
    if (!canCheck.value) return
    clear()
    const controller = new AbortController()
    current = controller
    checking.value = true
    network = readSignal()
    network.addEventListener('abort', clear, { once: true })
    try {
      const { checkBlockchain } = await import('@/helpers/api/check-blockchain')
      if (controller.signal.aborted) return
      const start = performance.now()
      const block = await checkBlockchain(controller.signal)
      if (!controller.signal.aborted) {
        if (block) elapsed.value = Math.round(performance.now() - start)
        else unavailable.value = true
      }
    } catch {
      if (!controller.signal.aborted) unavailable.value = true
    } finally {
      if (controller === current) {
        checking.value = false
        current = undefined
      }
    }
  }
  watch([torOn, () => state.mode, () => tor.isReady], clear, { flush: 'sync' })
  watch(
    () => state.route,
    () => {
      if (!checking.value) clear()
    }
  )
  onUnmounted(clear)
  onMounted(() => {
    void connectionRoute().catch(() => {})
  })
  return { t, state, torOn, status, details, result, canCheck, check, setConnectionMode, MODES }
}
