<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useMarketI18n } from '../../i18n'
import { useSessionStore } from '../../stores/session'
const props = defineProps<{ room: string; event: string; kind: 'image' | 'video' }>()
const { t } = useMarketI18n()
const inbox = useSessionStore().sdk!.inbox!
const box = ref<HTMLElement>()
const src = ref('')
const failed = ref(false)
const busy = ref(false)
let observer: IntersectionObserver | undefined
let request: AbortController | undefined
function clear() {
  if (src.value) URL.revokeObjectURL(src.value)
  src.value = ''
}
async function load() {
  if (!inbox.readMedia || busy.value) return
  observer?.disconnect()
  clear()
  busy.value = true
  failed.value = false
  const run = (request = new AbortController())
  const timer = props.kind === 'image' ? setTimeout(() => run.abort(), 45000) : undefined
  try {
    const blob = await inbox.readMedia(props.room, props.event, run.signal)
    if (!run.signal.aborted) src.value = URL.createObjectURL(blob)
    else failed.value = true
  } catch {
    failed.value = true
  } finally {
    clearTimeout(timer)
    busy.value = false
  }
}
onMounted(() => {
  if (props.kind === 'video') return
  if (typeof IntersectionObserver === 'undefined') return void load()
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) void load()
    },
    { rootMargin: '200px' }
  )
  if (box.value) observer.observe(box.value)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  request?.abort()
  clear()
})
</script>
<template>
  <div ref="box" class="media">
    <button v-if="!src || failed" type="button" :disabled="busy" @click="load">
      {{ busy ? '...' : t(failed ? 'chat.retry' : kind === 'video' ? 'chat.video' : 'chat.photo') }}
    </button>
    <video
      v-else-if="kind === 'video'"
      :src="src"
      controls
      autoplay
      playsinline
      @error="failed = true"
    />
    <img v-else :src="src" :alt="t('chat.photo')" @error="failed = true" />
  </div>
</template>
<style scoped>
.media {
  width: min(280px, 52vw);
  max-width: 100%;
  min-height: 40px;
}
button {
  border: 0;
  background: var(--muted);
  color: var(--link);
  font: inherit;
  cursor: pointer;
  min-height: 40px;
  width: 100%;
  border-radius: 10px;
}
img,
video {
  display: block;
  width: 100%;
  max-height: 36vh;
  object-fit: contain;
  border-radius: 8px;
}
</style>
