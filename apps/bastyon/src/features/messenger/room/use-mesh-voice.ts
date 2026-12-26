/**
 * Голосовое в чате LXMF: запись MediaRecorder → Ogg Opus или Codec2 (src/mesh/voice.ts),
 * как у Sideband. Кнопка: первое нажатие — запись, второе — отправить,
 * «✕» — отменить. Запись дольше MAX_SECONDS останавливается и уходит сама.
 */

import { useMicrophoneActivityStore } from '@/stores/microphone-activity-store'
import { computed, onBeforeUnmount, ref } from 'vue'
import type { MeshAttachment } from '@/db/types'
import { secondsLimit, type Rate } from '@/mesh/codec2/frames'
import { VOICE_BITRATE, VOICE_TYPES, voiceAttachment } from '@/mesh/voice'

/** Две минуты: около 240 КБ даже у WebKit, в предел сообщения LXMF влезает. */
export const MAX_SECONDS = secondsLimit

export type MeshVoiceError = 'unsupported' | 'not_opus' | 'codec2' | { mic: unknown }

function supportedType(): string | null {
  const MR = (window as Window & { MediaRecorder?: typeof MediaRecorder }).MediaRecorder
  return VOICE_TYPES.find((t) => MR?.isTypeSupported?.(t)) ?? null
}

export function useMeshVoice(opts: {
  onRecorded: (voice: MeshAttachment) => void
  onError: (e: MeshVoiceError) => void
}) {
  const mic = useMicrophoneActivityStore()
  const format = ref<Rate | 'opus'>('opus')
  const encoding = ref(false)
  let conversion: AbortController | undefined
  let reserved = false
  let generation = 0
  const recording = ref(false)
  const seconds = ref(0)
  const available = computed(() => !!navigator.mediaDevices?.getUserMedia && !!supportedType())

  let recorder: MediaRecorder | null = null
  let stream: MediaStream | null = null
  let chunks: Blob[] = []
  let timer: ReturnType<typeof setInterval> | null = null
  let startedAt = 0
  let send = false

  function release(): void {
    if (timer) clearInterval(timer)
    timer = null
    stream?.getTracks().forEach((t) => t.stop())
    stream = null
    recorder = null
    generation++
    if (reserved) mic.mesh = false
    reserved = false
    recording.value = false
  }

  async function finish(type: string, mode: Rate | 'opus'): Promise<void> {
    const run = generation
    const ctrl = new AbortController()
    conversion = ctrl
    encoding.value = true
    try {
      const blob = new Blob(chunks, { type })
      chunks = []
      const data = await blob.arrayBuffer()
      if (run !== generation) return
      const voice =
        mode === 'opus'
          ? voiceAttachment(new Uint8Array(data))
          : await (await import('@/mesh/codec2')).encodeVoice(data, mode, ctrl.signal)
      if (run !== generation) return
      if (voice) opts.onRecorded(voice)
      else opts.onError('not_opus')
    } catch {
      if (run === generation) opts.onError(mode === 'opus' ? 'not_opus' : 'codec2')
    } finally {
      if (conversion === ctrl) {
        conversion = undefined
        encoding.value = false
      }
    }
  }

  async function start(): Promise<void> {
    if (encoding.value || mic.call || mic.recording) return
    const mode = format.value
    const type = supportedType()
    if (!type) {
      opts.onError('unsupported')
      return
    }
    reserved = true
    mic.mesh = true
    const attempt = ++generation
    try {
      const source = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      })
      if (attempt !== generation) {
        source.getTracks().forEach((track) => track.stop())
        return
      }
      stream = source
    } catch (e) {
      if (attempt !== generation) return
      release()
      opts.onError({ mic: e })
      return
    }
    chunks = []
    send = false
    try {
      const mr = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: VOICE_BITRATE })
      mr.ondataavailable = (ev) => {
        if (attempt === generation && ev.data.size > 0) chunks.push(ev.data)
      }
      mr.onerror = () => {
        if (attempt !== generation) return
        release()
        chunks = []
        opts.onError('unsupported')
      }
      mr.onstop = () => {
        if (attempt !== generation) return
        const deliver = send
        release()
        if (deliver) void finish(type, mode)
        else chunks = []
      }
      mr.start()
      recorder = mr
    } catch (e) {
      console.warn('[mesh voice] recorder failed:', e)
      release()
      opts.onError('unsupported')
      return
    }
    startedAt = Date.now()
    seconds.value = 0
    recording.value = true
    timer = setInterval(() => {
      seconds.value = Math.floor((Date.now() - startedAt) / 1000)
      if (seconds.value >= MAX_SECONDS) stop()
    }, 250)
  }

  /** Остановить и отправить. */
  function stop(): void {
    if (!recorder || recorder.state === 'inactive') return
    send = true
    try {
      recorder.stop()
    } catch {
      release()
      opts.onError('unsupported')
    }
  }

  function cancel(): void {
    conversion?.abort()
    conversion = undefined
    encoding.value = false
    send = false
    try {
      if (recorder && recorder.state !== 'inactive') recorder.stop()
    } finally {
      release()
      chunks = []
    }
  }

  onBeforeUnmount(cancel)

  const busy = computed(() => encoding.value || (!recording.value && (mic.call || mic.recording)))
  return { busy, format, encoding, recording, seconds, available, start, stop, cancel }
}
