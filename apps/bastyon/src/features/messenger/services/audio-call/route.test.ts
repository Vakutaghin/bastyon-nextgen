import { describe, expect, it, vi } from 'vitest'
import { audioRoutesFromStats, counterDelta, readAudioCallRoutes, type AudioMetrics } from './route'

function report(...entries: Record<string, unknown>[]): RTCStatsReport {
  return new Map(entries.map((entry) => [String(entry.id), entry]))
}
function pair(id: string, local: string, remote: string) {
  return [
    {
      id,
      type: 'candidate-pair',
      state: 'succeeded',
      localCandidateId: id + 'l',
      remoteCandidateId: id + 'r',
    },
    { id: id + 'l', type: 'local-candidate', candidateType: local, address: 'private' },
    { id: id + 'r', type: 'remote-candidate', candidateType: remote },
  ]
}
const transport = (id: string) => ({ id, type: 'transport', selectedCandidatePairId: id + 'pair' })
const rtp = (type: string, transportId: string) => ({ id: type, type, kind: 'audio', transportId })

describe('audio route', () => {
  it('follows the selected pair for each audio direction and discards addresses', () => {
    const routes = audioRoutesFromStats(
      report(
        rtp('inbound-rtp', 'a'),
        rtp('outbound-rtp', 'b'),
        transport('a'),
        transport('b'),
        ...pair('apair', 'host', 'srflx'),
        ...pair('bpair', 'relay', 'relay'),
        ...pair('unused', 'relay', 'host')
      )
    )
    expect(routes).toEqual({
      receiving: { kind: 'direct', local: 'host', remote: 'srflx' },
      sending: { kind: 'turn', local: 'relay', remote: 'relay' },
    })
  })
  it.each([
    ['redacted', 'relay', 'turn'],
    ['relay', 'redacted', 'turn'],
    ['prflx', 'redacted', 'unknown'],
    ['prflx', 'host', 'unknown'],
    ['host', 'prflx', 'unknown'],
    ['relay', 'prflx', 'turn'],
  ])('classifies %s / %s as %s', (local, remote, kind) => {
    expect(
      audioRoutesFromStats(report(transport('a'), ...pair('apair', local, remote))).sending.kind
    ).toBe(kind)
  })
  it('does not guess from a succeeded/nominated pair or ambiguous transports', () => {
    const entries = pair('apair', 'relay', 'host')
    expect(
      audioRoutesFromStats(report({ ...entries[0], nominated: true }, ...entries.slice(1))).sending
        .kind
    ).toBe('unknown')
    expect(
      audioRoutesFromStats(report(transport('a'), transport('b'), ...entries)).receiving.kind
    ).toBe('unknown')
    expect(
      audioRoutesFromStats(report({ ...entries[0], selected: true }, ...entries.slice(1))).sending
        .kind
    ).toBe('turn')
  })
  it('reports selected-pair RTT and directional RTP interval counters', () => {
    const m: AudioMetrics = { sending: {}, receiving: {} }
    const [selected, local, remote] = pair('apair', 'relay', 'host')
    audioRoutesFromStats(
      report(
        transport('a'),
        { ...selected, currentRoundTripTime: 0.08 },
        { ...local, protocol: 'udp', relayProtocol: 'tcp' },
        { ...remote, protocol: 'udp' },
        { ...rtp('outbound-rtp', 'a'), packetsSent: 42, remoteId: 'far' },
        { id: 'far', type: 'remote-inbound-rtp', packetsLost: 3, jitter: 0.02 },
        { ...rtp('inbound-rtp', 'a'), packetsReceived: 37, packetsLost: 1, jitter: 0.01 }
      ),
      m
    )
    expect(m.sending).toMatchObject({
      packets: 42,
      lost: 3,
      jitterMs: 20,
      rttMs: 80,
      localProtocol: 'udp',
      relayProtocol: 'tcp',
    })
    expect(m.receiving).toMatchObject({ packets: 37, lost: 1, jitterMs: 10 })
    expect(counterDelta(m.sending, { source: m.sending.source, lost: 2 }, 'lost')).toBe(1)
    expect(counterDelta(m.sending, { source: 'different', packets: 0 }, 'packets')).toBeUndefined()
    expect(
      counterDelta(m.receiving, { source: m.receiving.source, packets: 200 }, 'packets')
    ).toBeUndefined()
  })
  it('uses the audio ICE transport if getStats is unsupported', async () => {
    const endpoint = {
      track: { kind: 'audio' },
      transport: {
        iceTransport: {
          state: 'connected',
          getSelectedCandidatePair: () => ({ local: { type: 'relay' }, remote: { type: 'host' } }),
        },
      },
    }
    const pc = {
      iceConnectionState: 'connected',
      getStats: async () => {
        throw Error()
      },
      getTransceivers: () => [
        { sender: endpoint, receiver: endpoint, currentDirection: 'sendrecv' },
      ],
    }
    expect((await readAudioCallRoutes(pc as unknown as RTCPeerConnection)).sending).toEqual({
      kind: 'turn',
      local: 'relay',
      remote: 'host',
    })
  })
  it('uses relay-only policy without rewriting or leaking ICE data', async () => {
    const pc = {
      iceConnectionState: 'connected',
      getStats: async () => report(transport('a'), ...pair('apair', 'prflx', 'host')),
      getConfiguration: () => ({ iceTransportPolicy: 'relay', iceServers: [{ urls: 'private' }] }),
    }
    const routes = await readAudioCallRoutes(pc as unknown as RTCPeerConnection)
    for (const path of Object.values(routes))
      expect(path).toEqual({ kind: 'turn', local: 'prflx', remote: 'host', localRelay: true })
  })
  it('discards a stuck report and lets the next sample recover', async () => {
    vi.useFakeTimers()
    try {
      let finish!: (stats: RTCStatsReport) => void
      const stuck = new Promise<RTCStatsReport>((resolve) => {
        finish = resolve
      })
      const direct = report(transport('a'), ...pair('apair', 'host', 'host'))
      const pc = {
        iceConnectionState: 'connected',
        getStats: vi.fn().mockReturnValueOnce(stuck).mockResolvedValue(direct),
      } as unknown as RTCPeerConnection
      const pending = readAudioCallRoutes(pc)
      await vi.advanceTimersByTimeAsync(3000)
      const result = await pending
      expect(result.sending.kind).toBe('unknown')
      expect((await readAudioCallRoutes(pc)).sending.kind).toBe('direct')
      finish(direct)
      await Promise.resolve()
      expect(result.sending.kind).toBe('unknown')
    } finally {
      vi.useRealTimers()
    }
  })
  it('drops a sample if ICE disconnected while getStats was pending', async () => {
    const pc = {
      iceConnectionState: 'connected',
      getStats: async () => {
        pc.iceConnectionState = 'disconnected'
        return report(transport('a'), ...pair('apair', 'host', 'host'))
      },
    }
    expect((await readAudioCallRoutes(pc as unknown as RTCPeerConnection)).receiving.kind).toBe(
      'unknown'
    )
  })
})

it('passes only the selected relay to the session pool without putting its URL in diagnostics', async () => {
  const [selected, local, remote] = pair('apair', 'relay', 'host')
  const url = 'turn:relay.test:443?transport=tcp'
  const pc = {
    iceConnectionState: 'connected',
    getStats: async () =>
      report(
        transport('a'),
        selected!,
        { ...local, url },
        { ...remote, url: 'private' },
        ...pair('other', 'relay', 'host')
      ),
  } as unknown as RTCPeerConnection
  const observe = vi.fn()
  const metrics: AudioMetrics = { sending: {}, receiving: {} }
  const routes = await readAudioCallRoutes(pc, metrics, observe)
  expect(observe).toHaveBeenCalledExactlyOnceWith(url)
  expect(JSON.stringify({ routes, metrics })).not.toContain('relay.test')
})
