import type { MatrixClient } from 'matrix-js-sdk'
import { defineStore } from 'pinia'
import { allowed, bucket, count, latency } from '../../lib/support-report-summary'
import type { AudioCallRoutes, AudioMetrics } from './route'

import { probeTurn } from './turn-probe'
import { turnTransport } from './turn-pool'

export function offered(servers: RTCIceServer[]) {
  const kinds = new Set(servers.flatMap((s) => [s.urls].flat().map(turnTransport)))
  return {
    udp: kinds.has('udp'),
    tcp: kinds.has('tcp'),
    tcp443: kinds.has('tcp443'),
    tls: kinds.has('tls'),
    tls443: kinds.has('tls443'),
  }
}

function quality() {
  let packets = 0
  let lost = 0
  let jitter = -1
  let rtt = -1
  let receiving = 'unknown'
  let sending = 'unknown'
  let protocol = 'unknown'
  let switches = 0
  return {
    sample(routes: AudioCallRoutes, metrics: AudioMetrics) {
      const current = routes.sending.kind
      if (current !== 'unknown') {
        if (sending !== 'unknown' && sending !== current) switches++
        sending = allowed(current, ['direct', 'turn'])
        protocol = allowed(metrics.sending.relayProtocol, ['tcp', 'udp', 'tls'])
      }
      if (routes.receiving.kind !== 'unknown')
        receiving = allowed(routes.receiving.kind, ['direct', 'turn'])
      const rx = metrics.receiving
      if (rx.packets !== undefined && rx.lost !== undefined) {
        packets += rx.packets
        lost += rx.lost
      }
      jitter = Math.max(jitter, rx.jitterMs ?? -1)
      rtt = Math.max(rtt, rx.rttMs ?? metrics.sending.rttMs ?? -1)
    },
    report: () => ({
      sending,
      receiving,
      relayTransport: protocol,
      switches: count(switches),
      peakRttMs: bucket(rtt, [80, 150, 300, 600, 1000]),
      peakJitterMs: bucket(jitter, [10, 30, 60, 120]),
      lossPercent: bucket((100 * lost) / (packets + lost), [1, 3, 5, 10, 25]),
    }),
  }
}

// One in-memory summary per signed-in session. Never keep a call, a candidate,
// Matrix identifiers, a timestamp, an exception or a server address here.
export const useCallDiagnostics = defineStore('callDiagnostics', () => {
  function fresh() {
    return {
      metrics: quality(),
      connecting: 0,
      setup: -1,
      outages: 0,
      recovered: 0,
      retries: 0,
      relay: false,
      iceError: false,
      microphoneLost: false,
      endUndelivered: false,
      result: 'active',
      turn: offered([]),
    }
  }
  let run: ((signal: AbortSignal) => ReturnType<typeof probeTurn>) | undefined
  function bind(client: MatrixClient) {
    const lifetime = new AbortController()
    run = (signal) => probeTurn(client, signal, lifetime.signal)
    return () => {
      lifetime.abort()
      latest = undefined
      run = undefined
    }
  }
  let latest: ReturnType<typeof fresh> | undefined
  function begin() {
    latest = fresh()
    return latest
  }
  function report() {
    if (!latest) return undefined
    const d = latest
    return {
      result: allowed(d.result, [
        'active',
        'ended',
        'failed',
        'micError',
        'policy',
        'iceTimeout',
        'transportClosed',
        'unanswered',
      ]),
      setupMs: latency(d.setup),
      interruptions: count(d.outages),
      recoveries: count(d.recovered),
      iceRetries: count(d.retries),
      iceError: d.iceError === true,
      relayCandidate: d.relay === true,
      turn: {
        udp: d.turn.udp === true,
        tcp: d.turn.tcp === true,
        tcp443: d.turn.tcp443 === true,
        tls: d.turn.tls === true,
        tls443: d.turn.tls443 === true,
      },
      microphoneLost: d.microphoneLost === true,
      endUndelivered: d.endUndelivered === true,
      ...d.metrics.report(),
    }
  }
  return { begin, report, bind, check: (signal: AbortSignal) => run?.(signal) }
})
export type CallDiagnostics = ReturnType<ReturnType<typeof useCallDiagnostics>['begin']>
