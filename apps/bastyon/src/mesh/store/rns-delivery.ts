import { computed, ref } from 'vue'
import { radioErrorFrom } from '../radio/types'
import { rnsSync, type RnsEvent, type RnsInterfaceStatus } from '../reticulum/rns-api'

export const DELIVERY_MINUTES = [5, 15, 30, 60] as const
export function deliveryMinutes(value: number) {
  return DELIVERY_MINUTES.find((n) => n === value) ?? 0
}

// The native command only starts the transfer. Keep the lock until its final event.
export function useRnsDelivery(running: () => boolean) {
  const syncState = ref<{ state: string; received: number; reason?: string } | null>(null)
  const syncing = computed(() => ['requesting', 'receiving'].includes(syncState.value?.state ?? ''))
  let node: string | null = null
  let minutes = 0
  let online = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | null = null
  let request = 0
  let watchdog: ReturnType<typeof setTimeout> | undefined
  function watchProgress(id: number) {
    clearTimeout(watchdog)
    watchdog = setTimeout(() => {
      if (id !== request || !syncing.value) return
      request++
      syncState.value = { state: 'failed', received: syncState.value?.received ?? 0 }
      schedule(false)
    }, 15 * 60_000)
  }
  let lastAttempt = -Infinity

  function cancelTimer() {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function schedule(restored: boolean) {
    cancelTimer()
    if (!running() || !node || syncing.value || !online.size || !minutes) return
    // A flapping interface must not flood the radio.
    const delay = restored ? Math.max(0, lastAttempt + 60_000 - Date.now()) : minutes * 60_000
    timer = setTimeout(() => {
      timer = null
      if (online.size && minutes) void sync().catch(() => {})
    }, delay)
  }

  async function sync() {
    if (!running() || !node || syncing.value) return
    cancelTimer()
    const id = ++request
    lastAttempt = Date.now()
    syncState.value = { state: 'requesting', received: 0 }
    try {
      watchProgress(id)
      await rnsSync(id)
    } catch (e) {
      if (request !== id || !running()) return
      clearTimeout(watchdog)
      syncState.value = { state: 'failed', received: 0, reason: radioErrorFrom(e).code }
      schedule(false)
      throw e
    }
  }

  function event(ev: Extract<RnsEvent, { kind: 'sync' }>) {
    if (!syncing.value || (ev.request !== undefined && ev.request !== request)) return
    clearTimeout(watchdog)
    syncState.value = { state: ev.state, received: ev.received, reason: ev.reason }
    if (!syncing.value) {
      request++
      schedule(false)
    } else watchProgress(request)
  }

  function configure(dest: string | null, interval: number) {
    const changed = dest !== node
    if (changed) {
      clearTimeout(watchdog)
      syncState.value = null
      request++
      lastAttempt = -Infinity
    }
    const wasManual = !minutes
    node = dest
    minutes = deliveryMinutes(interval)
    schedule(changed || wasManual)
  }

  function connection(interfaces: RnsInterfaceStatus[]) {
    // A hub can recover while a LAN peer is still online.
    const next = interfaces.filter((i) => i.online).map((i) => i.name)
    const restored = next.some((name) => !online.has(name))
    online = new Set(next)
    if (restored || !online.size) schedule(true)
  }

  function stop() {
    cancelTimer()
    clearTimeout(watchdog)
    online.clear()
    node = null
    request++
    syncState.value = null
  }
  return { sync, syncState, syncing, event, configure, connection, stop }
}
