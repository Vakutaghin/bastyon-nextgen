<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Activity } from '@lucide/vue'
import type { VideoTraffic } from '@/features/media/player/services/video-traffic'
import { useTrafficStats } from '@/features/media/player/composables/use-traffic-stats'
const props = defineProps<{ traffic: VideoTraffic }>()
defineEmits<{ open: [] }>()
const { t } = useI18n()
const { source } = useTrafficStats(props)
</script>
<template>
  <button
    data-player-control
    class="source"
    type="button"
    :title="t('videoTraffic.title')"
    :aria-label="t('videoTraffic.title') + ' - ' + t('videoTraffic.' + source)"
    @click.stop="$emit('open')"
  >
    <Activity :size="16" /><span>{{ t('videoTraffic.' + source) }}</span>
  </button>
</template>
