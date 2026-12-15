import { computed, onScopeDispose, ref, watch } from 'vue'
import { usePlayback } from '@/composables/use-playback'

export function useUpNext() {
  const { queue, next, previous, jump } = usePlayback()
  const following = computed(
    () => queue.upcoming[0] ?? (queue.repeat === 'all' ? queue.items[queue.order[0]!] : undefined)
  )
  const COUNTDOWN = 5
  const countdown = ref<number | null>(null)
  let timer: ReturnType<typeof setInterval> | null = null

  function stopTimer(): void {
    if (timer) clearInterval(timer)
    timer = null
    countdown.value = null
  }

  /** Ролик доиграл: «повтор одного» — тот же сразу, иначе отсчёт до следующего. */
  function onEnded(): void {
    stopTimer()
    if (queue.repeat === 'one' || (queue.repeat === 'all' && queue.items.length === 1)) {
      next(true)
      return
    }
    if (!queue.hasNext) return
    countdown.value = COUNTDOWN
    timer = setInterval(() => {
      if (countdown.value === null) return
      countdown.value -= 1
      if (countdown.value <= 0) goNext()
    }, 1000)
  }

  function goNext(): void {
    stopTimer()
    next()
  }

  function cancel(): void {
    stopTimer()
  }

  function close(): void {
    stopTimer()
    queue.clear()
  }

  // Нельзя перелистывать уже другой ролик по таймеру прежнего.
  watch([() => queue.generation, () => queue.active], stopTimer, { flush: 'sync' })
  onScopeDispose(stopTimer)
  return { queue, previous, jump, countdown, following, onEnded, goNext, cancel, close }
}
