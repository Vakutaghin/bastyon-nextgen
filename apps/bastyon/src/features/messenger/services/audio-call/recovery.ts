import type { AudioMetrics } from './route'
import type { MatrixClient } from 'matrix-js-sdk'
import { type TurnPool, turnTransport } from './turn-pool'
import { offered, type CallDiagnostics } from './diagnostics'

// The SDK handles 'disconnected' and 'failed' itself. Its timers do not
// cover an initial ICE check stuck in 'checking' or repeated state changes.
export function watchRecovery(
  pc: RTCPeerConnection,
  client: MatrixClient,
  outbound: boolean,
  data: CallDiagnostics,
  finish: (cause: 'iceTimeout' | 'transportClosed') => void,
  pool: TurnPool
) {
  let active = true
  let connected = false
  let handoff: ReturnType<typeof setTimeout> | undefined
  let lastRestart = -Infinity
  let selected: string | undefined
  const confirmed = new Set<string>()
  let current = new Set<string>()
  const attempted = new Set<string>()
  function configure(servers: RTCIceServer[], mode: 'initial' | 'rotate' | 'refresh') {
    const config = pc.getConfiguration()
    if (!servers.length) return false
    const choices = pool.select(servers, mode === 'rotate' ? attempted : undefined)
    const urls = new Set(choices.flatMap((s) => [s.urls].flat()))
    const fresh = [...urls].some((url) => turnTransport(url) && !attempted.has(url))
    // Before gathering, only touch it if the selection actually changed.
    if (
      mode !== 'initial' ||
      choices.length !== servers.length ||
      choices.some((s, i) => s !== servers[i])
    ) {
      try {
        pc.setConfiguration({ ...config, iceServers: choices })
      } catch {
        return false
      }
    }
    current = urls
    urls.forEach((url) => attempted.add(url))
    return fresh
  }
  function remember(url?: string) {
    if (!active || !url || !current.has(url) || !turnTransport(url)) return
    confirmed.add(url)
    pool.remember(url, true)
  }
  let preferredRelay = false
  let deadline: ReturnType<typeof setTimeout> | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  const transports = new Set<RTCDtlsTransport>()
  const ready = () => ['connected', 'completed'].includes(pc.iceConnectionState)
  function cancel() {
    clearTimeout(deadline)
    clearTimeout(retry)
    deadline = retry = undefined
  }
  function dtlsChanged() {
    // A final DTLS close from the other party can precede Matrix hangup
    // or arrive when signalling has been lost entirely.
    if (!active || !connected || pc.signalingState === 'closed') return
    if (transports.size && [...transports].every((t) => t.state === 'closed'))
      finish('transportClosed')
  }
  function refresh(rotate = false, renew = true) {
    if (!active || pc.signalingState === 'closed') return false
    const servers = client.getTurnServers?.()
    if (!servers?.length || client.getTurnServersExpiry() <= Date.now()) {
      // Do not queue retries after hangup or a policy change. A late
      // credential refresh may only help this same stalled connection.
      if (renew && client.checkTurnServers)
        void client
          .checkTurnServers()
          .then((ok) => {
            if (!ok || !active || ready()) return
            const rotated = refresh(rotate, false)
            if (rotated && !connected) restart()
          })
          .catch(() => {})
      return false
    }
    data.turn = offered(servers)
    return configure(servers, rotate ? 'rotate' : 'refresh')
  }

  function restart() {
    if (
      !active ||
      pc.signalingState !== 'stable' ||
      !pc.restartIce ||
      performance.now() - lastRestart < 2500
    )
      return
    try {
      pc.restartIce()
      lastRestart = performance.now()
      data.retries++
    } catch {
      // The SDK also restarts on ICE disconnection.
    }
  }
  function switchPath() {
    if (!active || pc.signalingState === 'closed') return
    if (selected && navigator.onLine !== false) {
      pool.remember(selected, false)
      confirmed.delete(selected)
      selected = undefined
    }
    refresh(true)
  }
  function networkChanged() {
    if (!active) return
    confirmed.clear()
    attempted.clear()
    selected = undefined
    clearTimeout(handoff)
    const resume = (attempt: number) => {
      if (
        !active ||
        pc.signalingState === 'closed' ||
        (!connected && pc.iceConnectionState === 'new')
      )
        return
      if (pc.signalingState !== 'stable' && attempt < 5) {
        handoff = setTimeout(() => resume(attempt + 1), 500)
        return
      }
      refresh()
      restart()
    }
    handoff = setTimeout(() => resume(0), 500)
  }
  function changed() {
    if (!active || pc.signalingState === 'closed') return
    if (ready()) {
      // A temporary relay preference must not prevent a later failover
      // to direct ICE. Never relax a caller's explicit relay-only policy.
      if (preferredRelay) {
        try {
          pc.setConfiguration({ ...pc.getConfiguration(), iceTransportPolicy: 'all' })
          preferredRelay = false
        } catch {
          /* The established relay remains usable. */
        }
      }
      if (!connected && data.connecting) data.setup = performance.now() - data.connecting
      if (connected && deadline !== undefined) data.recovered++
      connected = true
      attempted.clear()
      current.forEach((url) => attempted.add(url))
      cancel()
      for (const t of pc.getTransceivers?.() ?? []) {
        const dtls = t.sender.transport
        if (dtls && !transports.has(dtls)) {
          transports.add(dtls)
          dtls.addEventListener('statechange', dtlsChanged)
        }
      }
      return
    }
    if (deadline !== undefined) return
    // With no viable candidates, ICE can remain 'new' even after the
    // answer. Never count time spent waiting for somebody to pick up.
    if (pc.iceConnectionState === 'new' && (!pc.localDescription || !pc.remoteDescription)) return
    if (connected) data.outages++
    else data.connecting = performance.now()
    deadline = setTimeout(
      () => {
        if (active && !ready()) finish('iceTimeout')
      },
      connected ? 12000 : 20000
    )
    if (connected) {
      switchPath()
      return
    }
    // Stagger the peers. The answerer can be the only endpoint that
    // cannot reach its first set of servers, even if the caller has a relay.
    const fallback = () => {
      if (
        !active ||
        connected ||
        (!outbound && data.relay) ||
        !['checking', 'new'].includes(pc.iceConnectionState) ||
        pc.signalingState !== 'stable' ||
        !pc.restartIce
      )
        return
      const rotated = refresh(!data.relay)
      const config = pc.getConfiguration()
      if (
        !Object.values(data.turn).some(Boolean) ||
        (!rotated && (!outbound || config.iceTransportPolicy === 'relay'))
      )
        return
      try {
        // Only the caller can prefer relay, after an actual allocation.
        if (data.relay && config.iceTransportPolicy !== 'relay') {
          pc.setConfiguration({ ...config, iceTransportPolicy: 'relay' })
          preferredRelay = true
        }
        restart()
      } catch {
        /* Preserve the original connection deadline. */
      }
      if (rotated && !data.relay) retry = setTimeout(fallback, 5000)
    }
    retry = setTimeout(fallback, outbound ? 5000 : 7500)
  }
  const candidate = (event: RTCPeerConnectionIceEvent) => {
    if (event.candidate?.type === 'relay') {
      data.relay = true
      remember((event.candidate as RTCIceCandidate & { url?: string }).url)
    }
  }
  const error = ({ url, errorCode }: RTCPeerConnectionIceErrorEvent) => {
    data.iceError = true
    // A rejection of a credential is not evidence of network unreachability.
    if (errorCode === 701 && url && turnTransport(url) && current.has(url) && !confirmed.has(url))
      pool.remember(url, false)
  }
  const initial = pc.getConfiguration().iceServers ?? []
  data.turn = offered(initial)
  configure(initial, 'initial')
  pc.addEventListener('icecandidate', candidate)
  pc.addEventListener('icecandidateerror', error)
  const answered = () => {
    if (!connected && pc.signalingState === 'stable' && pc.iceConnectionState === 'new') changed()
  }
  pc.addEventListener('signalingstatechange', answered)
  pc.addEventListener('iceconnectionstatechange', changed)
  changed()
  function stop() {
    clearTimeout(handoff)
    active = false
    cancel()
    pc.removeEventListener('icecandidate', candidate)
    pc.removeEventListener('icecandidateerror', error)
    pc.removeEventListener('signalingstatechange', answered)
    pc.removeEventListener('iceconnectionstatechange', changed)
    transports.forEach((t) => t.removeEventListener('statechange', dtlsChanged))
  }
  return {
    stop,
    networkChanged,
    selectedRelay(url?: string) {
      if (!active) return
      selected = url && current.has(url) ? url : undefined
      if (selected) data.relay = true
      remember(selected)
    },
    stalled() {
      if (!active || !ready()) return
      switchPath()
      if (outbound) restart()
    },
  }
}

// A blackholed route can remain 'connected' for many seconds. Silence or
// mute alone must never restart ICE. Require unanswered connectivity checks
// as well as stopped inbound RTP. Retry once until the path responds again.
export function watchMediaFlow(restart: () => void) {
  let baseline: { requests: number; responses: number; since: number } | undefined
  let retried = false
  return (sample: AudioMetrics) => {
    const { requestsSent, responsesReceived, packets } = sample.receiving
    if (
      packets !== 0 ||
      requestsSent === undefined ||
      responsesReceived === undefined ||
      (sample.sending.packets ?? 0) <= 0 ||
      (baseline && (baseline.responses !== responsesReceived || baseline.requests > requestsSent))
    ) {
      baseline = undefined
      if ((packets ?? 0) > 0) retried = false
      return
    }
    baseline ??= { requests: requestsSent, responses: responsesReceived, since: performance.now() }
    if (
      !retried &&
      requestsSent > baseline.requests &&
      performance.now() - baseline.since >= (requestsSent - baseline.requests >= 2 ? 2000 : 4000)
    ) {
      retried = true
      restart()
    }
  }
}
