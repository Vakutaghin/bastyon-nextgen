import type { BarteronHost, HostAction, HostEventName, HostEvents } from './index'

// Local clients have no SDK bridge. Poll only outstanding operations.
export function createLocalEvents(
  read: () => Promise<HostAction[]>,
  owner: () => string | null,
  signal?: AbortSignal
) {
  const listeners = new Map<HostEventName, Set<(data: never) => void>>()
  const waiting = new Set<string>()
  let previous: string | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let running = false
  function emit<K extends HostEventName>(key: K, data: HostEvents[K]) {
    listeners.get(key)?.forEach((fn) => fn(data as never))
  }
  function schedule() {
    if (waiting.size && !timer && !running && !signal?.aborted) timer = setTimeout(tick, 20000)
  }
  function track(action: HostAction) {
    if (previous !== owner()) {
      waiting.clear()
      previous = owner()
    }
    if (action.id && !action.completed && !action.rejected && !waiting.has(action.id)) {
      waiting.add(action.id)
      emit('balance', {})
    }
    schedule()
    return action
  }
  async function actions() {
    const list = await read()
    return list.map(track)
  }
  async function tick() {
    clearTimeout(timer)
    timer = undefined
    if (running || signal?.aborted || !waiting.size) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    if (previous !== owner()) {
      waiting.clear()
      return
    }
    const user = previous
    running = true
    try {
      const list = await read()
      if (signal?.aborted || !user || user !== owner()) return
      for (const id of waiting) if (!list.some((item) => item.id === id)) waiting.delete(id)
      for (const item of list) {
        if (!item.id || !waiting.has(item.id)) continue
        if (item.completed || item.rejected) waiting.delete(item.id)
        emit('action', item)
        if (item.completed) {
          emit('block', {})
          emit('balance', {})
        }
      }
    } catch {
      // Losing the connection never settles an action.
    } finally {
      running = false
      schedule()
    }
  }
  const resume = () => {
    if (document.visibilityState === 'visible') void tick()
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', resume)
  signal?.addEventListener(
    'abort',
    () => {
      clearTimeout(timer)
      listeners.clear()
      waiting.clear()
      document.removeEventListener('visibilitychange', resume)
    },
    { once: true }
  )
  const on: BarteronHost['on'] = (key, fn) => {
    if (!listeners.has(key)) listeners.set(key, new Set())
    listeners.get(key)!.add(fn)
  }
  const off: BarteronHost['off'] = (key, fn) => {
    listeners.get(key)?.delete(fn)
  }
  return { on, off, actions, track }
}
