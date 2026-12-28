import { computed, ref, watch, type ComponentPublicInstance } from 'vue'
import type { Message } from '../types'
import { useMessengerStore } from '../store'

// Start shortly before scrolling into view. Disconnect after the first hit.
export function useVisibleMedia() {
  const visible = ref(typeof IntersectionObserver === 'undefined')
  const anchor = ref<HTMLElement>()
  function observe(el: Element | ComponentPublicInstance | null) {
    const node = el && '$el' in el ? el.$el : el
    anchor.value = node instanceof HTMLElement ? node : undefined
  }
  watch(
    anchor,
    (el, _, cleanup) => {
      if (!el || visible.value) return
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            observer.disconnect()
            visible.value = true
          }
        },
        { rootMargin: '320px' }
      )
      observer.observe(el)
      cleanup(() => observer.disconnect())
    },
    { flush: 'post' }
  )
  return { visible, observe }
}

export function useVideoPoster(props: { message: Message }) {
  const store = useMessengerStore()
  const { visible, observe } = useVisibleMedia()
  const posterSrc = ref('')
  watch(
    [() => props.message.id, () => props.message.info?.posterUrl, visible],
    async (_, __, cleanup) => {
      posterSrc.value = ''
      const m = props.message
      const url = m.info?.posterUrl
      if (m.type !== 'video' || !url) return
      if (url.startsWith('blob:')) {
        posterSrc.value = url
        return
      }
      if (!visible.value) return
      let current = true
      cleanup(() => {
        current = false
      })
      const secrets = m.info?.thumbnail_info?.secrets
      const data = await store.fetchAndDecryptMedia(
        {
          ...m,
          id: m.id + ':poster',
          type: 'image',
          url,
          info: {
            mimetype: 'image/jpeg',
            secrets:
              secrets && typeof secrets === 'object'
                ? (secrets as Record<string, unknown>)
                : undefined,
          },
        },
        'image/jpeg'
      )
      if (current && data) posterSrc.value = data
    },
    { immediate: true }
  )
  const durationLabel = computed(() => {
    const ms = Number(props.message.info?.duration)
    if (!Number.isFinite(ms) || ms <= 0) return ''
    const sec = Math.round(ms / 1000)
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')
  })
  return { posterSrc, observePoster: observe, durationLabel }
}
