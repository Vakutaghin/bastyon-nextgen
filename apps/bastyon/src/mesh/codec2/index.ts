import type { MeshAttachment } from '@/db/types'
import { codecInfo, mimeOf, secondsLimit, type Rate } from './frames'

async function processFrames(rate: Rate, input: Int16Array | Uint8Array, signal: AbortSignal) {
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
  const worker = new Worker(new URL('./codec.worker.ts', import.meta.url), { type: 'module' })
  let timeout: ReturnType<typeof setTimeout> | undefined
  let abort: () => void = () => {}
  try {
    return await new Promise<Uint8Array>((resolve, reject) => {
      abort = () => reject(new DOMException('Cancelled', 'AbortError'))
      signal.addEventListener('abort', abort, { once: true })
      const fail = () => reject(new Error('Codec2'))
      timeout = setTimeout(fail, 30000)
      worker.onerror = worker.onmessageerror = fail
      worker.onmessage = ({ data }) => (data instanceof Uint8Array ? resolve(data) : fail())
      worker.postMessage({ rate, input })
    })
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
    worker.terminate()
  }
}

export async function decodeVoice(blob: Blob, signal: AbortSignal) {
  const info = codecInfo(blob.type, blob.size)
  if (!info) throw Error('Codec2')
  const wav = await processFrames(info.rate, new Uint8Array(await blob.arrayBuffer()), signal)
  return new Blob([wav as BlobPart], { type: 'audio/wav' })
}

export async function encodeVoice(
  recorded: ArrayBuffer,
  rate: Rate,
  signal: AbortSignal
): Promise<MeshAttachment> {
  // OfflineAudioContext never plays the microphone recording to the speakers.
  const ctx = new OfflineAudioContext(1, 1, 8000)
  const audio = await ctx.decodeAudioData(recorded)
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
  if (!audio.length || audio.sampleRate !== 8000) throw Error('Codec2')
  // The recorder may finish a fraction of a second after the timer fires.
  const samples = new Int16Array(Math.min(audio.length, secondsLimit * 8000))
  const mono = audio.getChannelData(0)
  for (let i = 0; i < samples.length; i++)
    samples[i] = Math.round(Math.max(-1, Math.min(1, mono[i]!)) * 32767)
  const data = await processFrames(rate, samples, signal)
  return { kind: 'audio', name: 'voice-' + rate + '.c2', mime: mimeOf(rate), data }
}
