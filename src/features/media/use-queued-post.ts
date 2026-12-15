import { computed, watch, useTemplateRef } from 'vue'
import { useRoute } from 'vue-router'
import { QUEUE_QUERY } from '@/composables/use-playback'
import { usePlaybackQueueStore } from '@/stores/playback-queue-store'

export function useQueuedPost(id: () => string | undefined) {
  const route = useRoute()
  const queue = usePlaybackQueueStore()
  const card = useTemplateRef<{ replay: () => void }>('queuedCard')
  const upNext = useTemplateRef<{ onEnded: () => void; cancel: () => void }>('upNext')
  const inQueue = computed(() => queue.current?.type === 'video' && queue.current.id === id())
  const autoplayFromQueue = computed(() => inQueue.value && route.query[QUEUE_QUERY] === '1')
  // При повторе текущего ролика маршрут остается тем же.
  watch(
    () => queue.generation,
    () => {
      if (inQueue.value) card.value?.replay()
    },
    { flush: 'sync' }
  )
  return { inQueue, autoplayFromQueue, upNext }
}
