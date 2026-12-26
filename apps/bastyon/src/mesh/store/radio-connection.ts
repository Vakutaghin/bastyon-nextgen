import { computed, markRaw, ref, shallowRef } from 'vue'
import { useAuthStore } from '@/blockchain'
import { RadioError } from '../radio/types'
import type { MeshTarget } from '../radio/open-link'
import { useMeshChatStore } from './mesh-chat-store'
import {
  loadLastDevice,
  meshErrorCode,
  RECONNECT_DELAYS,
  saveLastDevice,
  sameTarget,
  type MeshConnectionStatus,
} from './radio-common'

interface Session {
  start(checkRadio?: () => void): Promise<void>
  close(): Promise<void>
  readonly isClosed: boolean
  on(event: 'closed', listener: (reason: string | null) => void): unknown
}

export function useRadioConnection<S extends Session>(options: {
  network: 'meshcore' | 'meshtastic'
  open: (to: MeshTarget) => Promise<S>
  identity: (s: S) => string
  wire: (s: S, live: () => boolean) => void
  ready: (s: S, retry: boolean) => void
  idle: () => void
  rebooting?: () => boolean
}) {
  const { network } = options
  const status = ref<MeshConnectionStatus>('idle')
  const error = ref<string | null>(null)
  const target = ref<MeshTarget | null>(null)
  const sessionOwner = ref<string | null>(null)
  const session = shallowRef<S | null>(null)
  const lastDevice = ref<MeshTarget | null>(null)
  const enabled = ref(false)
  const owner = () => useAuthStore().address ?? null
  let timer: ReturnType<typeof setTimeout> | null = null
  let version = 0
  let lastIdentity: string | null = null
  let attempt = 0
  let tail = Promise.resolve()

  function refreshLastDevice() {
    const saved = loadLastDevice(owner(), network)
    lastDevice.value = saved?.target ?? null
    enabled.value = !!saved?.autoKey
    if (status.value === 'idle') lastIdentity = saved?.autoKey ?? null
  }

  const autoConnect = computed({
    get: () => enabled.value,
    set: (value: boolean) => {
      if (!lastDevice.value || !owner()) return
      if (value && !lastIdentity) return
      saveLastDevice(owner(), network, lastDevice.value, value ? lastIdentity : null)
      enabled.value = value
    },
  })

  function cancel() {
    version++
    if (timer !== null) clearTimeout(timer)
    timer = null
    attempt = 0
  }

  // Native open cannot be interrupted (e.g. the USB permission dialog).
  // A newer request invalidates events immediately but waits for port release.
  function enqueue<T>(run: () => Promise<T>) {
    const result = tail.then(run)
    tail = result.then(
      () => {},
      () => {}
    )
    return result
  }

  function failed(reason: string | null) {
    status.value = 'idle'
    error.value = reason
    options.idle()
  }

  function retry(to: MeshTarget, address: string | null, reason: string | null) {
    const code = reason?.split(':')[0]?.trim() || null
    const delay = RECONNECT_DELAYS[attempt++]
    if (code === 'radio_changed' || code === 'ble_unavailable' || code === 'port_permission')
      return failed(code)
    if (delay === undefined) return failed('device_lost')
    status.value = 'reconnecting'
    error.value = options.rebooting?.() ? null : code
    timer = setTimeout(() => {
      timer = null
      if (owner() !== address) return failed(null)
      void run(to, true, lastIdentity)
    }, delay)
  }

  function run(
    to: MeshTarget,
    reconnecting: boolean,
    expected: string | null = null
  ): Promise<string | null> {
    const id = ++version
    const address = owner()
    const live = () => version === id && owner() === address
    const previous = session.value
    session.value = null
    target.value = to
    status.value = reconnecting ? 'reconnecting' : 'connecting'
    error.value = null
    return enqueue(async () => {
      await previous?.close().catch(() => {})
      if (!live()) return 'cancelled'
      let s: S | undefined
      try {
        await useMeshChatStore().ensureLoaded()
        if (!live()) return 'cancelled'
        const opened = await options.open(to)
        s = opened
        if (live()) {
          options.wire(s, live)
          s.on('closed', (reason) => {
            // Before start resolves the catch below owns the retry.
            if (!live() || session.value !== s) return
            version++
            session.value = null
            retry(to, address, reason)
          })
          // A USB path or LAN address can be reassigned to another radio.
          await s.start(() => {
            if (!live()) throw new RadioError('cancelled')
            if (expected && expected !== options.identity(opened))
              throw new RadioError('radio_changed')
          })
        }
        if (!live()) {
          await s.close()
          return 'cancelled'
        }
        if (s.isClosed) throw new RadioError('device_lost')
        sessionOwner.value = address
        session.value = markRaw(s)
        options.ready(s, reconnecting)
        attempt = 0
        const saved = loadLastDevice(address, network)
        lastIdentity = options.identity(s)
        enabled.value = !!saved && saved.autoKey === lastIdentity && sameTarget(saved.target, to)
        saveLastDevice(address, network, to, enabled.value ? lastIdentity : null)
        lastDevice.value = to
        status.value = 'connected'
        return null
      } catch (e) {
        await s?.close().catch(() => {})
        if (!live()) return 'cancelled'
        version++
        session.value = null
        const code = meshErrorCode(e)
        if (reconnecting) retry(to, address, code)
        else failed(code)
        return code
      }
    })
  }

  function connect(to: MeshTarget) {
    cancel()
    return run(to, false)
  }

  function autostart() {
    refreshLastDevice()
    if (status.value === 'idle' && enabled.value && lastDevice.value)
      return run(lastDevice.value, false, lastIdentity)
  }

  function disconnect() {
    cancel()
    const previous = session.value
    session.value = null
    failed(null)
    return enqueue(async () => {
      await previous?.close().catch(() => {})
    })
  }

  function resetConnection() {
    const closed = disconnect()
    lastDevice.value = target.value = null
    lastIdentity = null
    enabled.value = false
    return closed
  }

  return {
    status,
    error,
    target,
    session,
    sessionOwner: computed(() => (session.value ? sessionOwner.value : null)),
    lastDevice,
    refreshLastDevice,
    autoConnect,
    autostart,
    connect,
    disconnect,
    resetConnection,
  }
}
