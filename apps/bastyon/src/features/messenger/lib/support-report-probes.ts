// Only on explicit request. Check the configured route, never bypass Tor.
import { useCallDiagnostics } from '../services/audio-call/diagnostics'
import { checkBlockchain } from '@/helpers/api/check-blockchain'
import { matrixFetch } from '@/helpers/api/request'
import { getProductionMatrixBaseUrl } from '../services/matrix-service/matrix-base-url'
import { latency, seconds, status } from './support-report-summary'

async function probe(
  parent: AbortSignal,
  read: (signal: AbortSignal) => Promise<{ result: string | number; blockAgeS?: string }>
) {
  const start = performance.now()
  const controller = new AbortController()
  const cancel = () => controller.abort()
  parent.addEventListener('abort', cancel, { once: true })
  const timer = setTimeout(cancel, 5000)
  try {
    const stopped = new Promise<{ result: string }>((resolve) =>
      controller.signal.addEventListener('abort', () => resolve({ result: 'timeout' }), {
        once: true,
      })
    )
    if (parent.aborted) cancel()
    const outcome = controller.signal.aborted
      ? { result: 'cancelled' }
      : await Promise.race([
          stopped,
          read(controller.signal).catch(() => ({ result: 'unavailable' })),
        ])
    return { ...outcome, ms: latency(performance.now() - start) }
  } finally {
    clearTimeout(timer)
    parent.removeEventListener('abort', cancel)
  }
}

export async function checkServices(signal: AbortSignal) {
  const [rpc, matrixVersions, turn] = await Promise.all([
    probe(signal, async (signal) => {
      const block = await checkBlockchain(signal)
      if (!block) return { result: 'invalid' }
      const stamp = Number(block.time)
      return { result: 'ok', blockAgeS: stamp > 0 ? seconds(Date.now() / 1000 - stamp) : undefined }
    }),
    probe(signal, async (signal) => {
      const response = await matrixFetch(
        getProductionMatrixBaseUrl() + '/_matrix/client/versions',
        { method: 'GET', credentials: 'omit', redirect: 'error', signal }
      )
      if (!response.ok) return { result: status(response.status) }
      const versions = (await response.json())?.versions
      return {
        result:
          Array.isArray(versions) && versions.some((v) => typeof v === 'string' && v.length)
            ? 'ok'
            : 'invalid',
      }
    }),
    useCallDiagnostics().check(signal),
  ])
  return { rpc, matrixVersions, turn }
}
