<template>
  <SC_Traffic>
    <dl>
      <dt>{{ t('videoTraffic.source') }}</dt>
      <dd>{{ t('videoTraffic.' + source) }}</dd>
      <dt>{{ t('videoTraffic.server') }}</dt>
      <dd>{{ bytes(traffic.serverBytes) }}</dd>
      <dt>{{ t('videoTraffic.peer') }}</dt>
      <dd>{{ bytes(traffic.peerBytes) }}</dd>
      <dt>{{ t('videoTraffic.upload') }}</dt>
      <dd>{{ bytes(traffic.uploaded) }}</dd>
      <dt>{{ t('videoTraffic.share') }}</dt>
      <dd>{{ share }}</dd>
      <dt>{{ t('videoTraffic.connections') }}</dt>
      <dd>{{ traffic.active ? traffic.peers : t('videoTraffic.inactive') }}</dd>
    </dl>
    <p v-if="traffic.mode === 'server' && traffic.serverBytes + traffic.peerBytes > 0">
      {{ t('videoTraffic.partial') }}
    </p>
    <p v-if="traffic.active">{{ t('videoTraffic.notice') }}</p>
  </SC_Traffic>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bcp47 } from '@/i18n'
import { currentSource, type VideoTraffic } from '../services/video-traffic'
import { SC_Traffic } from '../styled'

const props = defineProps<{ traffic: VideoTraffic }>()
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
</script>
