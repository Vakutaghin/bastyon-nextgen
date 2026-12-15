<script setup lang="ts">
import { WifiOff, ArrowRight } from '@lucide/vue'
import { useBanner } from '@/features/media/offline/use-banner'
import { SC_Line } from './styled'
const props = defineProps<{ kind?: 'audio' | 'video'; current?: boolean }>()
const { t, visible, downloads, to } = useBanner(props)
</script>
<template>
  <SC_Line v-if="visible" role="status" data-testid="offline-banner">
    <WifiOff :size="18" /><span>{{ t('offlineVideo.noNetwork') }}</span>
    <router-link v-if="downloads && !current" :to="to"
      >{{ t('offlineVideo.downloadsLink') }} <ArrowRight :size="17"
    /></router-link>
  </SC_Line>
</template>
