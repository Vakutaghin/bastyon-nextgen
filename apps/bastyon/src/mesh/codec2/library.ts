import { codecInfo, mimeOf, secondsLimit, type Rate } from './frames'

interface Library {
  _initialize(): void
  memory: WebAssembly.Memory
  malloc(bytes: number): number
  free(p: number): void
  codec2_create(mode: number): number
  codec2_destroy(c: number): void
  codec2_samples_per_frame(c: number): number
  codec2_bytes_per_frame(c: number): number
  codec2_encode(c: number, bits: number, pcm: number): void
  codec2_decode(c: number, pcm: number, bits: number): void
}

// Isolate the codec state (including global noise synthesis state) per recording.
export function convert(module: WebAssembly.Module, rate: Rate, input: Int16Array | Uint8Array) {
  const encode = input instanceof Int16Array
  const spec = codecInfo(mimeOf(rate), encode ? undefined : input.length)
  if (!spec || !input.length || (encode && input.length > secondsLimit * 8000))
    throw Error('invalid frame size')
  const { samples, bytes, mode } = spec
  const lib = new WebAssembly.Instance(module).exports as unknown as Library
  lib._initialize()
  const c = lib.codec2_create(mode)
  if (!c) throw Error('unsupported mode')
  const p = lib.malloc(samples * 2),
    b = lib.malloc(bytes)
  try {
    if (
      !p ||
      !b ||
      lib.codec2_samples_per_frame(c) !== samples ||
      lib.codec2_bytes_per_frame(c) !== bytes
    )
      throw Error('incompatible codec')
    const pcm = new Int16Array(lib.memory.buffer, p, samples)
    const bits = new Uint8Array(lib.memory.buffer, b, bytes)
    if (encode) {
      const out = new Uint8Array(Math.ceil(input.length / samples) * bytes)
      for (let i = 0, j = 0; i < input.length; i += samples, j += bytes) {
        pcm.fill(0)
        pcm.set(input.subarray(i, i + samples))
        lib.codec2_encode(c, b, p)
        out.set(bits, j)
      }
      return out
    }
    const wav = new Uint8Array(44 + (input.length / bytes) * samples * 2)
    const view = new DataView(wav.buffer)
    wav.set(new TextEncoder().encode('RIFF....WAVEfmt '))
    view.setUint32(4, wav.length - 8, true)
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true)
    view.setUint16(22, 1, true)
    view.setUint32(24, 8000, true)
    view.setUint32(28, 16000, true)
    view.setUint16(32, 2, true)
    view.setUint16(34, 16, true)
    wav.set(new TextEncoder().encode('data'), 36)
    view.setUint32(40, wav.length - 44, true)
    const output = new Int16Array(wav.buffer, 44)
    for (let i = 0, j = 0; i < input.length; i += bytes, j += samples) {
      bits.set(input.subarray(i, i + bytes))
      lib.codec2_decode(c, p, b)
      output.set(pcm, j)
    }
    return wav
  } finally {
    lib.free(p)
    lib.free(b)
    lib.codec2_destroy(c)
  }
}
