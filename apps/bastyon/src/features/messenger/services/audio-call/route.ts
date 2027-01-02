// Never retain addresses, server URLs, SDP or the raw stats report in call state.
export interface AudioRoute {
  kind: 'unknown' | 'direct' | 'turn'
  local: RTCIceCandidateType | null
  remote: RTCIceCandidateType | null
  localRelay?: boolean
}

export type Direction = 'sending' | 'receiving'
export type AudioCallRoutes = Record<Direction, AudioRoute>

function candidateType(value: unknown): RTCIceCandidateType | null {
  switch (value) {
    case 'host':
    case 'srflx':
    case 'prflx':
    case 'relay':
      return value
    default:
      return null
  }
}

function route(localType?: unknown, remoteType?: unknown): AudioRoute {
  const local = candidateType(localType)
  const remote = candidateType(remoteType)
  // Chromium can report a TURN leg as peer-reflexive on both endpoints.
  if (local === 'relay' || remote === 'relay') return { kind: 'turn', local, remote }
  const direct = local && remote && local !== 'prflx' && remote !== 'prflx'
  return { kind: direct ? 'direct' : 'unknown', local, remote }
}

interface StatsEntry {
  id: string
  type: string
  kind?: string
  mediaType?: string
  transportId?: string
  selectedCandidatePairId?: string
  selected?: boolean
  state?: string
  dtlsState?: string
  localCandidateId?: string
  remoteCandidateId?: string
  candidateType?: string
  currentRoundTripTime?: number
  requestsSent?: number
  responsesReceived?: number
  protocol?: string
  relayProtocol?: string
  packetsSent?: number
  packetsReceived?: number
  packetsLost?: number
  jitter?: number
  remoteId?: string
}

export interface PathMetrics {
  rttMs?: number
  localProtocol?: string
  remoteProtocol?: string
  relayProtocol?: string
  jitterMs?: number
  packets?: number
  lost?: number
  source?: string
  requestsSent?: number
  responsesReceived?: number
}

export type AudioMetrics = Record<Direction, PathMetrics>

function milliseconds(value?: number) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value * 1000)
    : undefined
}

function protocol(value?: string) {
  return value && ['udp', 'tcp', 'tls'].includes(value) ? value : undefined
}

function transportRoute(
  entries: Map<string, StatsEntry>,
  transportId?: string,
  metrics?: PathMetrics
): AudioRoute {
  const transport = transportId ? entries.get(transportId) : undefined
  if (
    transport &&
    (transport.type !== 'transport' || ['closed', 'failed'].includes(transport.dtlsState ?? ''))
  )
    return route()

  let pair: StatsEntry | undefined
  if (transport?.selectedCandidatePairId) {
    pair = entries.get(transport.selectedCandidatePairId)
  } else {
    // Some older engines report selected on the pair instead of its transport.
    const selected = [...entries.values()].filter(
      (entry) =>
        entry.type === 'candidate-pair' &&
        entry.selected === true &&
        (!transportId || entry.transportId === transportId)
    )
    if (selected.length === 1) pair = selected[0]
    const owner = entries.get(pair?.transportId ?? '')
    if (owner?.dtlsState === 'closed' || owner?.dtlsState === 'failed') return route()
  }
  if (pair?.type !== 'candidate-pair' || (pair.state && pair.state !== 'succeeded')) return route()
  const local = entries.get(pair.localCandidateId ?? '')
  const remote = entries.get(pair.remoteCandidateId ?? '')
  if (metrics) {
    metrics.requestsSent = pair.requestsSent
    metrics.responsesReceived = pair.responsesReceived
    metrics.rttMs = milliseconds(pair.currentRoundTripTime)
    metrics.localProtocol = protocol(local?.protocol)
    metrics.remoteProtocol = protocol(remote?.protocol)
    metrics.relayProtocol = protocol(local?.relayProtocol)
  }
  const result = route(
    local?.type === 'local-candidate' && local.candidateType,
    remote?.type === 'remote-candidate' && remote.candidateType
  )
  if (local?.type === 'local-candidate' && protocol(local.relayProtocol)) {
    result.kind = 'turn'
    result.localRelay = true
  }
  return result
}

export function audioRoutesFromStats(
  report: RTCStatsReport,
  metrics?: AudioMetrics
): AudioCallRoutes {
  const entries = new Map<string, StatsEntry>()
  const rtp = { sending: [] as StatsEntry[], receiving: [] as StatsEntry[] }
  const transports = new Set<string>()
  const audio = { sending: new Set<string>(), receiving: new Set<string>() }
  report.forEach((entry: StatsEntry) => {
    entries.set(entry.id, entry)
    if (
      entry.type === 'transport' &&
      entry.dtlsState !== 'closed' &&
      entry.dtlsState !== 'failed'
    ) {
      transports.add(entry.id)
    }
    if ((entry.kind ?? entry.mediaType) === 'audio') {
      const direction =
        entry.type === 'outbound-rtp'
          ? 'sending'
          : entry.type === 'inbound-rtp'
            ? 'receiving'
            : null
      if (direction) {
        rtp[direction].push(entry)
        if (entry.transportId) audio[direction].add(entry.transportId)
      }
    }
  })
  function forDirection(direction: Direction): AudioRoute {
    const ids = audio[direction]
    const details = metrics?.[direction]
    const stream = rtp[direction][0]
    if (details && stream && rtp[direction].length === 1) {
      const receiving = direction === 'receiving'
      const remote = entries.get(stream.remoteId ?? '')
      const receiver = receiving
        ? stream
        : remote?.type === 'remote-inbound-rtp'
          ? remote
          : undefined
      details.source = stream.id
      details.packets = receiving ? stream.packetsReceived : stream.packetsSent
      details.lost = receiver?.packetsLost
      details.jitterMs = milliseconds(receiver?.jitter)
    }
    const relevant = ids.size ? ids : transports
    if (relevant.size > 1) return route()
    return transportRoute(entries, relevant.values().next().value, details)
  }
  return { sending: forDirection('sending'), receiving: forDirection('receiving') }
}

function iceRoute(pc: RTCPeerConnection, direction: Direction): AudioRoute {
  const transports = new Set<RTCIceTransport>()
  for (const transceiver of pc.getTransceivers?.() ?? []) {
    const sending = direction === 'sending'
    const endpoint = sending ? transceiver.sender : transceiver.receiver
    if (
      endpoint.track?.kind !== 'audio' ||
      !transceiver.currentDirection ||
      transceiver.currentDirection === 'inactive' ||
      transceiver.currentDirection === (sending ? 'recvonly' : 'sendonly')
    )
      continue
    const ice = endpoint.transport?.iceTransport
    if (!ice || (ice.state !== 'connected' && ice.state !== 'completed')) return route()
    transports.add(ice)
  }
  if (transports.size !== 1) return route()
  const pair = transports.values().next().value?.getSelectedCandidatePair?.()
  return route(pair?.local?.type, pair?.remote?.type)
}

/** One sample for an audio call. Stats may disappear during an ICE restart. */
export async function readAudioCallRoutes(
  pc: RTCPeerConnection,
  metrics?: AudioMetrics,
  onSelectedRelay?: (url?: string) => void
): Promise<AudioCallRoutes> {
  const connected = () =>
    pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed'
  const unknown = { sending: route(), receiving: route() }
  if (!connected()) return unknown
  let routes = unknown
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    // Some WebViews leave getStats pending. Never let an old route stick
    // indefinitely or let a late report overwrite the next sample.
    const stats = await Promise.race([
      pc.getStats(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(reject, 2500)
      }),
    ])
    routes = audioRoutesFromStats(stats, metrics)
    // Pass only to the private session pool, never put a URL in diagnostics.
    if (onSelectedRelay && connected()) {
      for (const entry of stats.values()) {
        if (entry.type !== 'transport' || !entry.selectedCandidatePairId) continue
        const pair = stats.get(entry.selectedCandidatePairId)
        const local = stats.get(pair?.localCandidateId)
        if (local) onSelectedRelay(local.candidateType === 'relay' ? local.url : undefined)
        break
      }
    }
  } catch {
    // Some WebViews expose only the selected pair on the ICE transport.
  } finally {
    clearTimeout(timer)
  }
  if (!connected()) return unknown
  for (const direction of ['sending', 'receiving'] as const) {
    if (routes[direction].local && routes[direction].remote) continue
    try {
      const fallback = iceRoute(pc, direction)
      if (
        fallback.kind !== 'unknown' &&
        (fallback.kind === 'turn' || routes[direction].kind !== 'turn')
      ) {
        routes[direction] = fallback
      }
    } catch {
      // Diagnostics are best-effort, including WebViews with partial ICE APIs.
    }
  }
  try {
    // Preserve the original ICE types for diagnostics, including prflx.
    if (pc.getConfiguration?.().iceTransportPolicy === 'relay') {
      for (const path of [routes.sending, routes.receiving]) {
        path.kind = 'turn'
        path.localRelay = true
      }
    }
  } catch {
    // Some WebViews omit configuration details.
  }
  return routes
}

/** Counters can restart after renegotiation. Only compare the same RTP stream. */
export function counterDelta(
  current: PathMetrics,
  previous: PathMetrics | undefined,
  key: 'packets' | 'lost'
) {
  const a = previous?.[key],
    b = current[key]
  if (
    !current.source ||
    current.source !== previous?.source ||
    a === undefined ||
    b === undefined ||
    b < a
  )
    return undefined
  return b - a
}
