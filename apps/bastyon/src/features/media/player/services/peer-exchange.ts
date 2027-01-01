// The original Bastyon wire protocol uses the master URL, the zero-based
// variant index in manifest order, and the HLS media sequence number.
import { P2PMediaManager } from 'p2p-media-loader-core-basyton/dist/p2p-media-manager'
import { SegmentsMemoryStorage } from 'p2p-media-loader-core-basyton/dist/segments-memory-storage'
import type { Segment } from 'p2p-media-loader-core-basyton/dist/loader-interface'
import type { PeerVideoSource } from '@/helpers/api/peertube-url'
import type { VideoTraffic } from './video-traffic'

export type HashTable = Record<string, string | Record<string, string>>

const mirrorFile = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}(-\d+-fragmented\.mp4)$/i

export function expectedHash(table: HashTable, url: string, range?: string): string | undefined {
  const file = new URL(url).pathname.split('/').pop()!
  let entry = table[file]
  // Зеркало может поменять UUID. Допускаем лишь один вариант того же
  // разрешения, с обязательной проверкой диапазона и SHA-256.
  if (!Object.prototype.hasOwnProperty.call(table, file) && range) {
    const suffix = mirrorFile.exec(file)?.[1]
    if (!suffix) return
    const candidates = Object.keys(table).filter((key) => mirrorFile.exec(key)?.[1] === suffix)
    if (candidates.length !== 1) return
    entry = table[candidates[0]!]
  }
  const hash = typeof entry === 'string' ? (!range ? entry : undefined) : entry?.[range ?? '']
  return typeof hash === 'string' && /^[a-f\d]{64}$/i.test(hash) ? hash.toLowerCase() : undefined
}

async function matches(data: ArrayBuffer, hash: string): Promise<boolean> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('') === hash
}

export class PeerExchange {
  private readonly storage = new SegmentsMemoryStorage({
    cachedSegmentExpiration: 300_000,
    cachedSegmentsCount: 24,
  })
  private readonly manager: P2PMediaManager
  private readonly pending = new Map<Segment, (data?: ArrayBuffer) => void>()
  private swarm = ''
  private closed = false
  private readonly expiry: ReturnType<typeof setInterval>

  constructor(
    private readonly source: PeerVideoSource,
    private readonly hashes: HashTable,
    private readonly traffic: VideoTraffic,
    private readonly consumeOnly: boolean
  ) {
    this.manager = new P2PMediaManager(this.storage, {
      useP2P: true,
      trackerAnnounce: source.trackers,
      peerRequestsPerAnnounce: 5,
      webRtcMaxMessageSize: 64 * 1024 - 1,
      p2pSegmentDownloadTimeout: 3000,
    })
    this.manager.on('peer-connected', () => {
      this.traffic.peers = this.manager.getPeers().size
      void this.announce()
    })
    this.manager.on('peer-closed', () => {
      this.traffic.peers = this.manager.getPeers().size
    })
    this.manager.on('segment-loaded', async (segment: Segment, data: ArrayBuffer) => {
      const finish = this.pending.get(segment)
      if (!finish) return
      try {
        const hash = expectedHash(this.hashes, segment.url, segment.range)
        finish(hash && (await matches(data, hash)) ? data : undefined)
      } catch {
        finish()
      }
    })
    this.manager.on('segment-error', (segment: Segment) => this.pending.get(segment)?.())
    this.manager.on('bytes-uploaded', (_segment, bytes: number) => {
      if (!this.closed) this.traffic.uploaded += bytes
    })
    this.expiry = setInterval(() => void this.announce(), 60_000)
  }

  segment(
    streamId: string | undefined,
    sn: number,
    url: string,
    range?: string
  ): Segment | undefined {
    const master = this.source.playlistUrl
    const swarm = streamId ? master + '+' + streamId : master
    if (this.closed || !expectedHash(this.hashes, url, range)) return
    if (swarm !== this.swarm) {
      for (const finish of this.pending.values()) finish()
      this.swarm = swarm
      this.manager.setStreamSwarmId(swarm, master)
      this.traffic.active = true
      this.traffic.peers = 0
    }
    return {
      masterSwarmId: master,
      masterManifestUri: master,
      streamId,
      id: swarm + '+' + sn,
      sequence: String(sn),
      priority: 0,
      url,
      range,
    }
  }

  private async announce(): Promise<void> {
    await this.storage.clean(this.source.playlistUrl)
    const entries = await this.storage.getSegmentsMap()
    if (this.closed || this.consumeOnly || !this.manager.getPeers().size) return
    const ids: string[] = []
    for (const { segment } of entries.values()) {
      if (segment.id === this.swarm + '+' + segment.sequence) ids.push(segment.sequence)
    }
    this.manager.sendSegmentsMapToAll(
      ids.length ? { [this.swarm]: [ids.join('|'), ids.map(() => 0)] } : {}
    )
  }

  // Keep our own copy before HLS transfers its ArrayBuffer to the transmuxer.
  async remember(segment: Segment, data: ArrayBuffer, verified: boolean): Promise<void> {
    if (this.closed || this.consumeOnly || data.byteLength > 2 * 1024 * 1024) return
    const copy = data.slice(0)
    const hash = expectedHash(this.hashes, segment.url, segment.range)
    if (!hash || (!verified && !(await matches(copy, hash))) || this.closed) return
    await this.storage.storeSegment({ ...segment, data: copy })
    await this.announce()
  }

  // Only wait for a peer that already advertises this exact segment.
  async receive(segment: Segment, signal: AbortSignal): Promise<ArrayBuffer | undefined> {
    if (this.closed || signal.aborted || !this.manager.download(segment)) return
    return new Promise<ArrayBuffer | undefined>((resolve) => {
      const cancel = () => finish()
      const finish = (value?: ArrayBuffer) => {
        if (!this.pending.delete(segment)) return
        clearTimeout(timer)
        signal.removeEventListener('abort', cancel)
        resolve(value)
        if (!value) {
          try {
            this.manager.abort(segment)
          } catch {
            // A closed data channel can throw during cancellation. HTTP can proceed.
          }
        }
      }
      const timer = setTimeout(cancel, 2000)
      this.pending.set(segment, finish)
      signal.addEventListener('abort', cancel, { once: true })
    })
  }

  destroy(): void {
    this.closed = true
    clearInterval(this.expiry)
    for (const finish of this.pending.values()) finish()
    this.manager.destroy()
    this.manager.removeAllListeners()
    void this.storage.destroy()
    this.traffic.peers = 0
    this.traffic.active = false
  }
}
