import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope } from 'vue'
import type { QueueItem } from '@/stores/playback-queue-store'
import { useUpNext } from './use-up-next'
const push = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({
  useRouter: () => ({ push, currentRoute: { value: { name: 'home' } } }),
}))

const clip = (id: string): QueueItem => ({
  id,
  url: 'peertube://video.test/' + id,
  type: 'video',
  title: id,
  artist: '',
  address: '',
  cover: null,
  duration: 30,
})
describe('Переход между видеопостами', () => {
  let scope: ReturnType<typeof effectScope>
  let panel: ReturnType<typeof useUpNext>
  beforeEach(() => {
    vi.useFakeTimers()
    push.mockReset()
    setActivePinia(createPinia())
    scope = effectScope()
    panel = scope.run(() => useUpNext())!
    panel.queue.play([clip('a'), clip('b'), clip('c')])
  })
  afterEach(() => {
    scope.stop()
    vi.useRealTimers()
  })
  it('повторное событие конца не запускает второй таймер', () => {
    panel.onEnded()
    panel.onEnded()
    vi.advanceTimersByTime(4000)
    expect(panel.countdown.value).toBe(1)
    vi.advanceTimersByTime(1000)
    expect(push).toHaveBeenCalledExactlyOnceWith({
      name: 'post',
      params: { txid: 'b' },
      query: { queue: '1' },
    })
  })
  it.each(['cancel', 'close', 'jump', 'stop'])('отменяет переход при %s', (action) => {
    panel.onEnded()
    if (action === 'jump') panel.jump(1)
    else if (action === 'stop') scope.stop()
    else if (action === 'cancel') panel.cancel()
    else panel.close()
    vi.advanceTimersByTime(6000)
    expect(panel.countdown.value).toBeNull()
    expect(push).toHaveBeenCalledTimes(action === 'jump' ? 1 : 0)
  })
  it('на последнем ролике предлагает первый только для повтора списка', () => {
    panel.queue.jump(2)
    panel.onEnded()
    expect(panel.countdown.value).toBeNull()
    panel.queue.cycleRepeat()
    panel.onEnded()
    expect(panel.following.value?.id).toBe('a')
    vi.advanceTimersByTime(5000)
    expect(panel.queue.current?.id).toBe('a')
  })
  it('сразу перезапускает ролик при повторе одного', () => {
    panel.queue.cycleRepeat()
    panel.queue.cycleRepeat()
    const before = panel.queue.generation
    panel.onEnded()
    expect(panel.queue.generation).toBe(before + 1)
    expect(panel.queue.current?.id).toBe('a')
    expect(panel.countdown.value).toBeNull()
  })
})
