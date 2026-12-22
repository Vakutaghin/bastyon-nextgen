<template>
  <SC_OfflineBanner v-if="visible" role="status" data-testid="offline-banner">
    <WifiOffIcon />
    <span>{{ t('offlineVideo.noNetwork') }}</span>
    <router-link v-if="downloads" :to="to">{{ t('offlineVideo.downloadsLink') }}</router-link>
  </SC_OfflineBanner>
</template>

<script setup lang="ts">
import { WifiOffIcon } from '@/components/icons'
import { SC_OfflineBanner } from './offline-video.styled'
import { useBanner } from '@/features/media/offline/use-banner'
const props = defineProps<{ kind?: 'video' | 'audio' }>()
const { t, visible, downloads, to } = useBanner(props)
</script>
