import { shallowRef, type Ref } from 'vue'
import { counterDelta, readAudioCallRoutes, type AudioCallRoutes, type AudioMetrics } from './route'

export function useCallMonitor(elapsed: Ref<number>) {
  const routes = shallowRef<AudioCallRoutes | null>(null)
  const metrics = shallowRef<AudioMetrics | null>(null)
  const transitions = shallowRef<{ time: number; sending: string; receiving: string }[]>([])

  function watchConnection(
    update: () => void,
    tick: () => void,
    connected: () => boolean,
    onSample: (routes: AudioCallRoutes, metrics: AudioMetrics) => void,
    onSelectedRelay: (url?: string) => void
  ) {
    let active = true
    let pc: RTCPeerConnection | undefined
    let sampling = false
    let generation = 0
    let previous: AudioMetrics | undefined
    const iceTransports = new Set<RTCIceTransport>()

    function reset() {
      generation++
      previous = undefined
      metrics.value = null
      routes.value = null
    }
    const sample = async () => {
      if (!active) return
      tick()
      if (!pc || sampling || !connected()) return
      sampling = true
      const seq = generation
      try {
        // Partial WebViews can expose stats without exposing ICE events.
        try {
          for (const transceiver of pc.getTransceivers?.() ?? []) {
            const transport = transceiver.sender.transport?.iceTransport
            if (!transport || iceTransports.has(transport)) continue
            transport.addEventListener('selectedcandidatepairchange', ice)
            iceTransports.add(transport)
          }
        } catch {
          /* The polling path still works. */
        }
        const sampleMetrics: AudioMetrics = { sending: {}, receiving: {} }
        const paths = await readAudioCallRoutes(pc, sampleMetrics, (url) => {
          if (active && seq === generation) onSelectedRelay(url)
        })
        if (!active || !connected() || seq !== generation) return
        routes.value = paths
        const display: AudioMetrics = { sending: {}, receiving: {} }
        for (const dir of ['sending', 'receiving'] as const) {
          const m = sampleMetrics[dir]
          display[dir] = {
            requestsSent: m.requestsSent,
            responsesReceived: m.responsesReceived,
            rttMs: m.rttMs,
            jitterMs: m.jitterMs,
            localProtocol: m.localProtocol,
            remoteProtocol: m.remoteProtocol,
            relayProtocol: m.relayProtocol,
            packets: counterDelta(m, previous?.[dir], 'packets'),
            lost: counterDelta(m, previous?.[dir], 'lost'),
          }
        }
        previous = sampleMetrics
        metrics.value = display
        onSample(paths, display)
        // The history lists routes, not individual ICE candidate types.
        const last = transitions.value[transitions.value.length - 1]
        if (
          (last?.sending !== paths.sending.kind || last?.receiving !== paths.receiving.kind) &&
          (paths.sending.kind !== 'unknown' || paths.receiving.kind !== 'unknown')
        ) {
          transitions.value = [
            ...transitions.value.slice(-7),
            { time: elapsed.value, sending: paths.sending.kind, receiving: paths.receiving.kind },
          ]
        }
      } finally {
        sampling = false
      }
    }
    const ice = () => {
      reset()
      update()
      void sample()
    }
    const attach = (connection: RTCPeerConnection) => {
      pc = connection
      pc.addEventListener('iceconnectionstatechange', ice)
    }

    const timer = setInterval(() => void sample(), 1000)
    function stop() {
      active = false
      clearInterval(timer)
      iceTransports.forEach((t) => t.removeEventListener('selectedcandidatepairchange', ice))
      pc?.removeEventListener('iceconnectionstatechange', ice)

      reset()
      transitions.value = []
    }
    return {
      attach,
      reset,
      stop,
      disconnected: () => pc && !['connected', 'completed'].includes(pc.iceConnectionState),
    }
  }
  return { routes, metrics, transitions, watchConnection }
}
