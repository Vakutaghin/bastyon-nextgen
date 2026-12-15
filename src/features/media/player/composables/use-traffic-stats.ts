import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bcp47 } from '@/i18n'
import { currentSource, type VideoTraffic } from '@/features/media/player/services/video-traffic'

export function useTrafficStats(props: { traffic: VideoTraffic }) {
  const { t, locale } = useI18n()
  const now = ref(performance.now())
  const timer = setInterval(() => {
    now.value = performance.now()
  }, 500)
  onBeforeUnmount(() => clearInterval(timer))
  const source = computed(() => currentSource(props.traffic, now.value))
  const share = computed(() => {
    const total = props.traffic.peerBytes + props.traffic.serverBytes
    return total
      ? new Intl.NumberFormat(bcp47(locale.value), {
          style: 'percent',
          maximumFractionDigits: 1,
        }).format(props.traffic.peerBytes / total)
      : t('videoTraffic.noData')
  })
  function bytes(value: number): string {
    if (!value && props.traffic.mode !== 'hls') return t('videoTraffic.noData')
    const unit = value >= 1_000_000 ? 'megabyte' : value >= 1000 ? 'kilobyte' : 'byte'
    const divisor = unit === 'megabyte' ? 1_000_000 : unit === 'kilobyte' ? 1000 : 1
    return new Intl.NumberFormat(bcp47(locale.value), {
      style: 'unit',
      unit,
      maximumFractionDigits: 1,
    }).format(value / divisor)
  }
  return { source, share, bytes }
}
