// LXMF FIELD_AUDIO contains consecutive octet-aligned frames (no file header).
export const rates = [700, 1200, 1300, 1400, 1600, 2400, 3200] as const
export type Rate = (typeof rates)[number]
export const secondsLimit = 120
export const canDecodeCodec2 = () =>
  typeof WebAssembly !== 'undefined' && typeof Worker !== 'undefined'
export const mimeOf = (rate: Rate) => 'audio/x-codec2;rate=' + rate
export function codecInfo(mime: string, size?: number) {
  const index = rates.findIndex((r) => mimeOf(r) === mime)
  const rate = rates[index]
  if (!rate) return null
  const samples = rate >= 2400 ? 160 : 320
  const bytes = Math.ceil((rate * samples) / 8000 / 8)
  size ??= bytes
  const duration = ((size / bytes) * samples) / 8
  if (!Number.isInteger(size) || size <= 0 || size % bytes || duration > secondsLimit * 1000)
    return null
  return { rate, samples, bytes, duration, mode: index === 0 ? 8 : 6 - index }
}
