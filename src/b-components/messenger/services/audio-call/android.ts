import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { ref, watch, type Ref } from 'vue'

interface AndroidOutput {
  id: string
  kind: 'earpiece' | 'speaker' | 'bluetooth' | 'wired' | 'otherOutput' | 'systemOutput'
}
interface OutputState {
  session: string
  interrupted: boolean
  outputs: AndroidOutput[]
  selected: string
}

interface NativeAudioCall {
  openOutputs(options: { session: string }): Promise<OutputState>
  selectOutput(options: { session: string; id: string }): Promise<OutputState>
  closeOutputs(options: { session: string }): Promise<void>
  addListener(
    event: 'outputsChanged',
    listener: (state: OutputState) => void
  ): Promise<PluginListenerHandle>
  startActive(): Promise<void>
  stopActive(): Promise<void>
  incomingPermission(): Promise<{ enabled: boolean }>
  setRinging(options: { expiresAt: number }): Promise<void>
}

export const androidCalls = registerPlugin<NativeAudioCall>('AudioCall')
export const hasAndroidCalls = () =>
  Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('AudioCall')

/** Keep the WebView microphone alive only after local capture starts for this call. */
export function useAndroidCallService(capturing: Ref<string | null>) {
  const backgroundUnavailable = ref(false)
  if (hasAndroidCalls()) {
    watch(
      capturing,
      (id, _, cleanup) => {
        backgroundUnavailable.value = false
        if (id === null) return
        let requested = false
        let disposed = false
        const start = () => {
          if (requested || document.hidden) return
          requested = true
          void androidCalls.startActive().then(
            () => {
              if (!disposed) backgroundUnavailable.value = false
            },
            () => {
              requested = false
              if (!disposed) backgroundUnavailable.value = true
            }
          )
        }
        document.addEventListener('visibilitychange', start)
        start()
        cleanup(() => {
          disposed = true
          document.removeEventListener('visibilitychange', start)
          if (requested) void androidCalls.stopActive().catch(() => {})
        })
      },
      { flush: 'sync' }
    )
  }
  return backgroundUnavailable
}

export function useAndroidCallOutputs(capturing: Ref<string | null>) {
  const enabled = hasAndroidCalls()
  const outputs = ref<AndroidOutput[]>([])
  const interrupted = ref(false)
  const selected = ref('')
  const failed = ref(false)
  const pending = ref(false)
  const apply = (state: OutputState) => {
    if (state.session !== capturing.value) return
    interrupted.value = state.interrupted
    outputs.value = state.outputs
    selected.value = state.outputs.some((item) => item.id === state.selected) ? state.selected : ''
  }
  if (enabled) {
    watch(
      capturing,
      (session, _, cleanup) => {
        interrupted.value = false
        outputs.value = []
        selected.value = ''
        pending.value = false
        failed.value = false
        if (!session) return
        let active = true
        let handle: PluginListenerHandle | undefined
        const open = async () => {
          try {
            handle = await androidCalls.addListener('outputsChanged', (state) => {
              if (active) apply(state)
            })
            if (!active) {
              await handle.remove()
              return
            }
            const state = await androidCalls.openOutputs({ session })
            if (active) apply(state)
          } catch {
            if (active) failed.value = true
          }
        }
        void open()
        cleanup(() => {
          active = false
          if (handle) void handle.remove().catch(() => {})
          void androidCalls.closeOutputs({ session }).catch(() => {})
        })
      },
      { flush: 'sync', immediate: true }
    )
  }
  async function select(id: string) {
    const session = capturing.value
    if (!session || interrupted.value || pending.value) return
    pending.value = true
    failed.value = false
    try {
      apply(await androidCalls.selectOutput({ session, id }))
    } catch {
      if (session === capturing.value) failed.value = true
    } finally {
      if (session === capturing.value) pending.value = false
    }
  }
  return { enabled, outputs, selected, failed, pending, interrupted, select }
}
