import { hasRadioCollision, nodeKey } from '@/mesh/ids'
import { ADV_TYPE } from '@/mesh/meshcore/constants'
import { BROADCAST_NUM } from '@/mesh/meshtastic/constants'
import type { useMeshConnectionStore } from '@/mesh/store/mesh-connection-store'
import type { useMeshtasticConnectionStore } from '@/mesh/store/meshtastic-connection-store'
import type { useReticulumStore } from '@/mesh/store/reticulum-store'

export const networks = ['meshtastic', 'meshcore', 'lxmf'] as const
export type Network = (typeof networks)[number]
export interface Point {
  id: string
  network: Network
  name: string
  latitude: number
  longitude: number
  time: number
  accuracy?: number
  bits?: number
  via?: string | null
  recipient?: string
}
export interface Recipient {
  id: string
  network: Network
  name: string
  address: string
  key?: string
}

export function mapData(
  owner: string,
  mt: ReturnType<typeof useMeshtasticConnectionStore>,
  mc: ReturnType<typeof useMeshConnectionStore>,
  rns: ReturnType<typeof useReticulumStore>,
  accepts: (source: string) => boolean,
  now: number
) {
  const points: Point[] = []
  const recipients = new Map<string, Recipient>()
  function add(network: Network, self: string, address: string, name: string, key?: string) {
    const id = [network, self, address, key].join('/')
    recipients.set(id, { id, network, address, name, key })
    return id
  }
  if (owner && mt.status === 'connected' && mt.sessionOwner === owner && mt.self) {
    const self = nodeKey(mt.self.nodeNum)
    const ids = new Map<number, string>()
    for (const n of mt.nodes) {
      if (n.isIgnored || n.num === mt.self.nodeNum || n.num === BROADCAST_NUM || !n.num) continue
      const address = nodeKey(n.num)
      const name = n.user?.longName || n.user?.shortName || '!' + address
      const recipient = n.user?.isUnmessagable
        ? undefined
        : add('meshtastic', self, address, name, n.user?.publicKey ?? undefined)
      if (recipient) ids.set(n.num, recipient)
      const p = n.position
      if (p)
        points.push({
          id: 'mt/' + address,
          network: 'meshtastic',
          name,
          latitude: p.latitude,
          longitude: p.longitude,
          time: p.time,
          bits: p.precisionBits,
          recipient,
        })
    }
    const ignored = new Set(mt.nodes.filter((n) => n.isIgnored).map((n) => n.num))
    for (const p of mt.measurements?.points ?? []) {
      if (ignored.has(p.from)) continue
      if (p.expire && p.expire <= now) continue
      points.push({
        id: 'wp/' + p.channel + '/' + p.id,
        network: 'meshtastic',
        name: p.name || '#' + p.id,
        latitude: p.latitude,
        longitude: p.longitude,
        time: p.time,
        recipient: ids.get(p.from),
      })
    }
  }
  if (owner && mc.status === 'connected' && mc.sessionOwner === owner && mc.self) {
    for (const c of mc.contacts) {
      if (c.publicKey === mc.self.publicKey) continue
      const name = c.name || c.publicKey.slice(0, 12)
      const recipient =
        c.type === ADV_TYPE.CHAT && !hasRadioCollision(mc.contacts, c.publicKey)
          ? add('meshcore', mc.self.publicKey, c.publicKey, name)
          : undefined
      if (c.lat !== null && c.lon !== null)
        points.push({
          id: 'mc/' + c.publicKey,
          network: 'meshcore',
          name,
          latitude: c.lat,
          longitude: c.lon,
          time: c.lastAdvert,
          recipient,
        })
    }
  }
  if (owner && rns.status === 'running' && rns.sessionOwner === owner && rns.address) {
    const known = new Map(rns.contacts.map((p) => [p.dest, p.name || p.dest.slice(0, 12)]))
    for (const [dest, name] of known)
      if (dest !== rns.address && accepts(dest)) add('lxmf', rns.address, dest, name)
    for (const p of rns.positions) {
      if (!accepts(p.source) || (p.via && !accepts(p.via))) continue
      const name = known.get(p.source) ?? p.source.slice(0, 12)
      points.push({
        ...p,
        id: 'lx/' + p.source + '/' + (p.via ?? ''),
        network: 'lxmf',
        name,
        recipient: p.via ? undefined : add('lxmf', rns.address, p.source, name),
      })
    }
  }
  return {
    recipients,
    points: points
      .filter((p) => Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180)
      .sort((a, b) => b.time - a.time),
  }
}

// The exact input is never persisted. Only this preview can be queued, as
// one ordinary direct message. No positioning, channel or advert commands.
export function geoMessage(lat: string, lon: string, digits: number) {
  const number = (s: string) =>
    /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(s.trim()) ? Number(s.replace(',', '.')) : NaN
  const a = number(lat),
    b = number(lon)
  if (![2, 3, 5].includes(digits) || !(Math.abs(a) <= 90 && Math.abs(b) <= 180)) return ''
  return 'geo:' + a.toFixed(digits) + ',' + b.toFixed(digits)
}
