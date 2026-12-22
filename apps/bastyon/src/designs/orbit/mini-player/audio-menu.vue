<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ListPlus, ListMusic } from '@lucide/vue'
import type { AdaptedPost } from '@/types/adapted-post'
import { postId, toQueueItems } from '@/services/media/media-post'
import OrbitButton from '../controls/orbit-button.vue'
import { queuePostId, usePlaybackQueueStore } from '@/stores/playback-queue-store'
import OrbitMenu from '../overlays/orbit-menu.vue'
const props = defineProps<{ post: AdaptedPost; album: boolean }>()
const { t } = useI18n()
const queue = usePlaybackQueueStore()
const items = computed(() => [
  { id: 'next', label: t('media.playNext') },
  { id: 'end', label: t('media.addToQueue') },
])
function enqueue(id: string) {
  if (id === 'next' || id === 'end') queue.enqueueAll(toQueueItems(props.post), id)
}
</script>
<template>
  <OrbitButton
    v-if="!queue.current && !album"
    variant="ghost"
    :icon-label="t('media.player')"
    :title="t('media.player')"
    @click="enqueue('end')"
    ><ListMusic :size="19"
  /></OrbitButton>
  <OrbitMenu
    v-else-if="queue.current && queuePostId(queue.current) !== postId(post)"
    :items="items"
    compact
    :label="t('media.addToQueue')"
    @select="enqueue"
    ><ListPlus :size="19"
  /></OrbitMenu>
</template>
