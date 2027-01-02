<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Download, Eye } from '@lucide/vue'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { useOfflineVideosStore } from '@/stores/offline-videos-store'
import {
  useOfflineDownload,
  offlineSourceFromPost,
  type OfflinePostLike,
} from '@/features/media/use-offline-download'
import type { OfflineQuality } from '@/services/offline-video/offline-job'
import { formatBytes } from '@/services/offline-video/format-bytes'
import { SC_VideoDetails } from './styled'

const props = defineProps<{
  views: string
  compact?: string
  qualities: readonly OfflineQuality[]
  post?: OfflinePostLike
  requestLogin?: () => void
}>()
const { t, locale } = useI18n()
const auth = useAuthStore()
const store = useOfflineVideosStore()
const { busy, download } = useOfflineDownload()

// На устройстве одна копия. После добавления в очередь ей управляет меню загрузки.
const options = computed(() => {
  if (!props.post || store.itemFor(props.post.videoUrl)) return []
  return props.qualities.map(({ height, size }) => ({
    height,
    title:
      t('offlineVideo.download') +
      ' ' +
      height +
      'p' +
      (size > 0 ? ' (' + formatBytes(size, locale.value) + ')' : ''),
  }))
})

function choose(height: number) {
  if (!props.post) return
  if (!auth.isUserAuthenticated && props.requestLogin) return props.requestLogin()
  download(offlineSourceFromPost(props.post), height)
}
</script>
<template>
  <SC_VideoDetails v-if="views || options.length" data-testid="video-details">
    <span v-if="views" data-testid="post-views" role="img" :title="views" :aria-label="views">
      <Eye :size="16" aria-hidden="true" />{{ compact || views }}
    </span>
    <button
      v-for="option in options"
      :key="option.height"
      type="button"
      :disabled="busy"
      :title="option.title"
      :aria-label="option.title"
      :data-testid="'video-download-' + option.height"
      @click.stop="choose(option.height)"
    >
      <Download :size="15" aria-hidden="true" />{{ option.height }}p
    </button>
  </SC_VideoDetails>
</template>
