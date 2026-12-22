import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Direction } from '@/features/messenger/services/audio-call/route'
import type { useAudioCallStore } from '@/features/messenger/store/audio-call-store'

// WebViews report only some counters. A missing measurement is different from a zero.
export function useCallMetrics(calls: ReturnType<typeof useAudioCallStore>) {
  const { t } = useI18n()
  function lines(dir: Direction) {
    const route = calls.routes?.[dir]
    const metrics = calls.metrics?.[dir]
    const ice = []
    const timing = []
    const packets = []
    if (route?.local || route?.remote)
      ice.push('ICE ' + (route.local ?? '-') + '/' + (route.remote ?? '-'))
    if (metrics?.localProtocol || metrics?.remoteProtocol)
      ice.push((metrics.localProtocol ?? '-') + '/' + (metrics.remoteProtocol ?? '-'))
    if (metrics?.relayProtocol) ice.push('TURN ' + metrics.relayProtocol)
    if (metrics?.rttMs != null) timing.push('RTT ' + metrics.rttMs + ' ms')
    if (metrics?.jitterMs != null) timing.push('jitter ' + metrics.jitterMs + ' ms')
    if (metrics?.packets != null) packets.push('RTP +' + metrics.packets)
    if (metrics?.lost != null) packets.push(t('messenger.calls.lost') + ' ' + metrics.lost)
    return [ice.join(' '), timing.join(', '), packets.join(', ')].filter(Boolean)
  }
  return computed(() => ({ sending: lines('sending'), receiving: lines('receiving') }))
}
