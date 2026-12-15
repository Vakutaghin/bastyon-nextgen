<script setup lang="ts">
import { Square, SquareCheck } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useAppPreferencesStore } from '@/stores/app-preferences-store'
import { useTrafficStats } from '@/features/media/player/composables/use-traffic-stats'
import type { VideoTraffic } from '@/features/media/player/services/video-traffic'
const props = defineProps<{ traffic: VideoTraffic }>()
const { t } = useI18n()
const prefs = useAppPreferencesStore()
const { source, bytes, share } = useTrafficStats(props)
</script>
<template>
  <button
    type="button"
    role="menuitemcheckbox"
    :aria-checked="prefs.showVideoSource"
    @click="prefs.set('showVideoSource', !prefs.showVideoSource)"
  >
    {{ t('videoTraffic.showSource') }}
    <component :is="prefs.showVideoSource ? SquareCheck : Square" :size="20" aria-hidden="true" />
  </button>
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
  <small v-if="traffic.mode === 'server' && traffic.serverBytes + traffic.peerBytes > 0">{{
    t('videoTraffic.partial')
  }}</small>
  <small v-if="traffic.active">{{ t('videoTraffic.notice') }}</small>
</template>
