import { watch } from 'vue'
import type { MatrixClient } from 'matrix-js-sdk'
import { useTorStore } from '@/stores/tor-store'
import { routeSignal } from '@/helpers/tor/route-lifetime'
import { deadline } from '../matrix-service/lifetime'
import { latency } from '../../lib/support-report-summary'
import { turnTransport } from './turn-pool'

const modes = ['udp', 'tcp', 'tcp443', 'tls', 'tls443'] as const

// Gathering a relay candidate verifies TURN allocation. No microphone,
// remote SDP, Matrix room or user identifier is needed for this check.
async function allocate(iceServers: RTCIceServer[], signal: AbortSignal) {
  const start = performance.now()
  if (signal.aborted) return { result: 'cancelled' }
  if (!iceServers.length) return { result: 'notOffered' }
  return new Promise<{ result: string; ms: string }>((resolve) => {
    let pc: RTCPeerConnection | undefined
    let done = false
    const finish = (result: string) => {
      if (done) return
      done = true
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      pc?.close()
      resolve({ result, ms: latency(performance.now() - start) })
    }
    const cancel = () => finish('cancelled')
    const timer = setTimeout(() => finish('timeout'), 4500)
    signal.addEventListener('abort', cancel, { once: true })
    try {
      pc = new RTCPeerConnection({ iceTransportPolicy: 'relay', iceServers })
      pc.onicecandidate = ({ candidate }) => {
        if (!candidate) finish('noRelay')
        else if (candidate.type === 'relay') finish('allocated')
      }
      pc.addTransceiver('audio', { direction: 'recvonly' })
      pc.createOffer()
        .then((offer) => {
          if (!done) return pc?.setLocalDescription(offer)
        })
        .catch(() => finish('unavailable'))
    } catch {
      finish('unavailable')
    }
  })
}

export async function probeTurn(client: MatrixClient, signal: AbortSignal, session: AbortSignal) {
  const tor = useTorStore()
  if (tor.wantsTor) return { result: 'blockedByPolicy' }
  if (typeof RTCPeerConnection !== 'function') return { result: 'unsupported' }
  const cancel = new AbortController()
  const stop = watch(
    () => tor.wantsTor,
    (wanted) => {
      if (wanted) cancel.abort()
    },
    { flush: 'sync' }
  )
  const check = deadline(signal, session, routeSignal(), cancel.signal)
  try {
    if (check.signal.aborted) return { result: 'cancelled' }
    // Use the session's own SDK credentials. No additional login or storage.
    if (!(client.getTurnServersExpiry() > Date.now() && client.getTurnServers().length)) {
      check.arm(5500)
      if (!(await check.wait(client.checkTurnServers()))) return { result: 'unavailable' }
    }
    if (check.signal.aborted || tor.wantsTor) return { result: 'cancelled' }
    check.arm(5000)
    const servers = client.getTurnServers()
    const checks = await Promise.all(
      modes.map((mode) =>
        allocate(
          servers
            .flatMap(({ urls, username, credential }) => {
              const selected = [urls]
                .flat()
                .filter((url) => turnTransport(url) === mode)
                .slice(0, 4)
              return selected.length ? [{ urls: selected, username, credential }] : []
            })
            .slice(0, 2),
          check.signal
        )
      )
    )
    if (check.signal.aborted) return { result: 'cancelled' }
    const [udp, tcp, tcp443, tls, tls443] = checks
    return { result: 'checked', udp, tcp, tcp443, tls, tls443 }
  } catch {
    return { result: check.signal.aborted ? 'cancelled' : 'unavailable' }
  } finally {
    stop()
    check.close()
  }
}
