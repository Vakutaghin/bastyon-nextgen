import { reactive } from 'vue'

export function createVideoTraffic() {
  return reactive({
    mode: 'idle' as 'idle' | 'hls' | 'server' | 'local',
    active: false,
    peers: 0,
    serverBytes: 0,
    peerBytes: 0,
    uploaded: 0,
    lastServer: -Infinity,
    lastPeer: -Infinity,
  })
}
export type VideoTraffic = ReturnType<typeof createVideoTraffic>

export function currentSource(traffic: VideoTraffic, now: number) {
  if (traffic.mode !== 'hls') return traffic.mode
  const server = now - traffic.lastServer < 5000
  const peer = now - traffic.lastPeer < 5000
  if (peer && server) return 'mixed'
  if (peer) return 'peer'
  return server ? 'server' : 'idle'
}
