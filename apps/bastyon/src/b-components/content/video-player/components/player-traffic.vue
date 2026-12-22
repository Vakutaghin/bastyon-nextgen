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
import { useI18n } from 'vue-i18n'
import type { VideoTraffic } from '@/features/media/player/services/video-traffic'
import { useTrafficStats } from '@/features/media/player/composables/use-traffic-stats'
import { SC_Traffic } from '../styled'

const props = defineProps<{ traffic: VideoTraffic }>()
const { t } = useI18n()
const { source, share, bytes } = useTrafficStats(props)
</script>
