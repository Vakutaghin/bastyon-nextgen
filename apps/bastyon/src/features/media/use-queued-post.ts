import { computed, inject, provide, watch, useTemplateRef, type InjectionKey } from 'vue'
import { useRoute } from 'vue-router'
import { QUEUE_QUERY } from '@/composables/use-playback'
import { usePlaybackQueueStore, type NativeStart } from '@/stores/playback-queue-store'

// В ленте и в открытом посте могут одновременно жить плееры одного URL.
// Только плеер внутри нужного поста получает состояние фонового просмотра.
const nativeVideoStart: InjectionKey<(url: string) => NativeStart | null> =
  Symbol('nativeVideoStart')

export function useQueuedVideoStart() {
  return inject(nativeVideoStart, () => null)
}

export function useQueuedPost(id: () => string | undefined) {
  const route = useRoute()
  const queue = usePlaybackQueueStore()
  const card = useTemplateRef<{ replay: () => void }>('queuedCard')
  const upNext = useTemplateRef<{ onEnded: () => void; cancel: () => void }>('upNext')
  const inQueue = computed(() => queue.current?.type === 'video' && queue.current.id === id())
  const autoplayFromQueue = computed(() => inQueue.value && route.query[QUEUE_QUERY] === '1')
  provide(nativeVideoStart, (url) =>
    inQueue.value && queue.current?.url === url ? queue.takeNativeStart() : null
  )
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
