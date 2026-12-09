import { ref, watch, useTemplateRef, type Ref } from 'vue'

export function useCallPlayer(stream: Ref<MediaStream | null>, browserOutputs = true) {
  const element = useTemplateRef<HTMLAudioElement>('callAudio')
  const blocked = ref(false)
  const outputs = ref<MediaDeviceInfo[]>([])
  const output = ref('')
  const outputError = ref(false)
  let changeOutput: ((id: string) => Promise<void>) | undefined

  async function play() {
    const audio = element.value
    const source = stream.value
    if (!audio || !source) return
    try {
      await audio.play()
      if (audio === element.value && source === stream.value) blocked.value = false
    } catch {
      if (audio === element.value && source === stream.value) blocked.value = true
    }
  }

  watch(
    [element, stream],
    ([audio, source], _, cleanup) => {
      blocked.value = false
      outputError.value = false
      outputs.value = []
      output.value = ''
      if (!audio || !source) return
      audio.srcObject = source
      void play()

      let active = true
      let version = 0
      let pending = Promise.resolve()
      const devices = navigator.mediaDevices
      const resumeIfPaused = () => {
        if (active && !document.hidden && audio.paused) void play()
      }
      document.addEventListener('visibilitychange', resumeIfPaused)
      window.addEventListener('pageshow', resumeIfPaused)
      // Keep competing devicechange events and manual selections in order.
      const select = (id: string) => {
        pending = pending.then(async () => {
          if (!active) return
          try {
            await audio.setSinkId(id)
            if (active) {
              output.value = audio.sinkId
              outputError.value = false
              resumeIfPaused()
            }
          } catch {
            if (active) outputError.value = true
          }
        })
        return pending
      }
      const refresh = async () => {
        const request = ++version
        try {
          const list = await devices.enumerateDevices()
          await pending
          if (!active || request !== version) return
          outputs.value = list.filter(
            (d) => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default'
          )
          const sink = audio.sinkId
          if (sink && sink !== 'default' && !outputs.value.some((d) => d.deviceId === sink)) {
            await select('')
          } else {
            output.value = sink === 'default' ? '' : sink
          }
        } catch {
          // The last known selection still works if the browser denies enumeration.
        }
      }
      if (
        browserOutputs &&
        typeof audio.setSinkId === 'function' &&
        typeof devices?.enumerateDevices === 'function'
      ) {
        changeOutput = select
        void refresh()
        devices.addEventListener?.('devicechange', refresh)
      }
      cleanup(() => {
        active = false
        document.removeEventListener('visibilitychange', resumeIfPaused)
        window.removeEventListener('pageshow', resumeIfPaused)
        changeOutput = undefined
        devices?.removeEventListener?.('devicechange', refresh)
        audio.pause()
        audio.srcObject = null
      })
    },
    { flush: 'post' }
  )
  return {
    blocked,
    play,
    outputs,
    output,
    selectOutput: (id: string) => changeOutput?.(id),
    outputError,
  }
}
