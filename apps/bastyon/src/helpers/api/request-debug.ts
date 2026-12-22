/** Только явная локальная диагностика для разработчика, без URL, текста ошибок и сети. */
type Sample = { service: 'http'; mode: 'tor'; ms: number; result: 'ok' | 'failed' }
let samples: Sample[] | undefined

export function captureTorTimings(enable: boolean): void {
  samples = import.meta.env.DEV && enable ? [] : undefined
}

export function torTimings(): readonly Sample[] {
  return samples?.slice() ?? []
}

export function recordTorRequest(ms: number, failed: boolean): void {
  if (!samples) return
  samples.push({
    service: 'http',
    mode: 'tor',
    ms: Math.round(ms),
    result: failed ? 'failed' : 'ok',
  })
  if (samples.length > 50) samples.shift()
}
