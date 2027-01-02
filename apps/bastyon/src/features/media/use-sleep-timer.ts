import { computed, onScopeDispose, ref, watch } from 'vue'
import type { Chapter } from '@/helpers/content/timecode-parser'

export function useSleepTimer(
  position: () => number,
  chapters: () => readonly Chapter[],
  pause: () => void
) {
  const deadline = ref(0)
  const boundary = ref<number | null>(null)
  const active = computed(() => deadline.value > 0 || boundary.value !== null)
  let timer: ReturnType<typeof setTimeout> | undefined

  function cancel() {
    clearTimeout(timer)
    deadline.value = 0
    boundary.value = null
  }
  function stop() {
    cancel()
    pause()
  }
  function set(minutes: number | 'chapter', from = position()) {
    cancel()
    if (minutes === 'chapter') {
      boundary.value = chapters().find((c) => c.start > from)?.start ?? Infinity
    } else if (minutes > 0) {
      deadline.value = Date.now() + minutes * 60000
      timer = setTimeout(stop, minutes * 60000)
    }
  }
  // В фоне WebView может отложить таймер до следующего события плеера.
  watch(
    () => (active.value ? position() : 0),
    (at) => {
      if (
        (boundary.value !== null && at >= boundary.value) ||
        (deadline.value && Date.now() >= deadline.value)
      )
        stop()
    },
    { flush: 'sync' }
  )
  function ended() {
    if (boundary.value === null) return false
    stop()
    return true
  }
  function nativeOptions() {
    if (deadline.value) return { sleepAtMs: deadline.value }
    if (boundary.value !== null)
      return {
        sleepPositionMs: Number.isFinite(boundary.value) ? Math.round(boundary.value * 1000) : -1,
      }
    return {}
  }
  onScopeDispose(cancel)
  return { deadline, boundary, active, set, cancel, ended, nativeOptions }
}
export type SleepTimer = ReturnType<typeof useSleepTimer>
