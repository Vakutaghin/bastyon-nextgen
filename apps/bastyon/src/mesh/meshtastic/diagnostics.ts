import { create, fromBinary, toBinary } from '@bufbuild/protobuf'
import { Mesh, StoreForward } from '@meshtastic/protobufs'
import {
  isBroadcast,
  PortNum,
  decodeRoutingError,
  RoutingError,
  type MtPacket,
  type MtPosition,
  type PacketInit,
} from './codec'
import { BROADCAST_NUM } from './constants'
import { MeshtasticError } from './client'

const RR = StoreForward.StoreAndForward_RequestResponse
type State = 'waiting' | 'done' | 'unavailable'
type Request = { id: number; to: number; state: State; timer?: ReturnType<typeof setTimeout> }
export interface Edge {
  from: number
  to: number
  snr: number | null
  time: number
}
export interface Path {
  edges: Edge[]
  loop: boolean
  partial: boolean
}
export interface Trace {
  forward: Path
  back: Path
}
export interface MapPoint {
  id: number
  from: number
  name: string
  description: string
  latitude: number
  longitude: number
  expire: number
  lockedTo: number
  time: number
  icon: number
  channel: number
}
export interface RangeSample {
  id: number
  from: number
  seq: number
  time: number
  snr: number
  rssi: number | null
  meters: number | null
  hops: number | null
}
export interface DiagnosticsView {
  edges: Edge[]
  routes: Map<number, Trace>
  trace?: { to: number; state: State }
  history?: { to: number; state: State; count: number; expected?: number }
  points: MapPoint[]
  range: RangeSample[]
  txBytes: number
  rxBytes: number
}
function path(from: number, to: number, via: number[], signal: number[], time: number): Path {
  if (!via.length && !signal.length) return { edges: [], loop: false, partial: true }
  const nodes = [from, ...via, to]
  const valid = signal.length === nodes.length - 1
  const edges = nodes.slice(1).map((dest, i) => {
    const snr = signal[i]
    return {
      from: nodes[i]!,
      to: dest,
      snr: valid && snr !== undefined && snr !== -128 ? snr / 4 : null,
      time,
    }
  })
  const known = nodes.filter((n) => n && !isBroadcast(n))
  return {
    edges,
    loop: new Set(known).size !== known.length,
    partial: !valid || known.length !== nodes.length || edges.some((e) => e.snr === null),
  }
}
export function distance(a?: MtPosition | null, b?: MtPosition | null): number | null {
  if (!a || !b) return null
  const k = Math.PI / 180
  const h =
    Math.sin(((a.latitude - b.latitude) * k) / 2) ** 2 +
    Math.cos(a.latitude * k) *
      Math.cos(b.latitude * k) *
      Math.sin(((a.longitude - b.longitude) * k) / 2) ** 2
  return Math.round(12742000 * Math.asin(Math.sqrt(Math.min(1, h))))
}
function trim<K, V>(map: Map<K, V>, limit: number) {
  while (map.size > limit) map.delete(map.keys().next().value!)
}

export class Diagnostics {
  private trace?: Request
  private history?: Request & { received: Set<string>; expected?: number }
  private edges = new Map<number, Edge[]>()
  private routes = new Map<number, Trace>()
  private points = new Map<string, MapPoint>()
  private range: RangeSample[] = []
  private txBytes = 0
  private rxBytes = 0
  constructor(
    private me: number,
    private send: (packet: PacketInit) => Promise<void>,
    private position: (num: number) => MtPosition | null | undefined,
    private changed: () => void,
    private timeout = 60000
  ) {}
  view(): DiagnosticsView {
    const t = this.trace,
      h = this.history
    return {
      edges: [...this.edges.values()].flat(),
      routes: new Map(this.routes),
      trace: t && { to: t.to, state: t.state },
      history: h && { to: h.to, state: h.state, count: h.received.size, expected: h.expected },
      points: [...this.points.values()],
      range: this.range,
      txBytes: this.txBytes,
      rxBytes: this.rxBytes,
    }
  }
  private update(r: Request, state: State) {
    clearTimeout(r.timer)
    r.state = state
    if (state === 'waiting') r.timer = setTimeout(() => this.update(r, 'unavailable'), this.timeout)
    this.changed()
  }
  async request(
    kind: 'trace' | 'history',
    to: number,
    channel: number,
    hopLimit: number,
    minutes = 60
  ) {
    if (
      !to ||
      isBroadcast(to) ||
      to === this.me ||
      this[kind]?.state === 'waiting' ||
      !Number.isInteger(minutes) ||
      minutes < 1 ||
      minutes > 1440
    )
      throw new MeshtasticError('rejected', 'invalid_setting')
    const id = crypto.getRandomValues(new Uint32Array(1))[0] || 1
    const r: Request = { to, id, state: 'waiting' }
    const trace = kind === 'trace'
    const portnum = trace ? PortNum.TRACEROUTE_APP : PortNum.STORE_FORWARD_APP
    const payload = trace
      ? new Uint8Array()
      : toBinary(
          StoreForward.StoreAndForwardSchema,
          create(StoreForward.StoreAndForwardSchema, {
            rr: RR.CLIENT_HISTORY,
            variant: { case: 'history', value: { window: minutes } },
          })
        )
    if (trace) this.trace = r
    else this.history = Object.assign(r, { received: new Set<string>() })
    this.update(r, 'waiting')
    try {
      await this.send({
        from: this.me,
        id,
        to,
        channel,
        hopLimit,
        portnum,
        payload,
        wantResponse: true,
        wantAck: true,
      })
      this.txBytes += payload.length
      this.changed()
    } catch (e) {
      this.update(r, 'unavailable')
      throw e
    }
  }
  rejected(id: number) {
    for (const r of [this.trace, this.history])
      if (r?.id === id && r.state === 'waiting') this.update(r, 'unavailable')
  }
  handle(p: MtPacket, deliver: (p: MtPacket) => void) {
    const d = p.decoded!
    const now = Math.floor(Date.now() / 1000),
      time = p.rxTime || now
    if (
      d.portnum === PortNum.TEXT_MESSAGE_APP &&
      this.history?.state === 'waiting' &&
      this.history.to === p.from &&
      p.to === this.me
    ) {
      const text = new TextDecoder().decode(d.payload)
      if (
        text === 'S&F - Busy. Try again shortly.' ||
        text === 'S&F not permitted on the public channel.'
      )
        this.update(this.history, 'unavailable')
      return
    }
    if (d.portnum === PortNum.ROUTING_APP) {
      if (d.requestId && decodeRoutingError(d.payload) !== RoutingError.NONE)
        this.rejected(d.requestId)
      return
    }
    if (!p.from || isBroadcast(p.from) || (!isBroadcast(p.to) && p.to !== this.me)) return
    switch (d.portnum) {
      case PortNum.NEIGHBORINFO_APP: {
        const data = fromBinary(Mesh.NeighborInfoSchema, d.payload)
        if (data.nodeId && data.nodeId !== p.from) return
        const edges = new Map<number, Edge>()
        for (const n of data.neighbors.slice(0, 32)) {
          if (!n.nodeId || n.nodeId === p.from || isBroadcast(n.nodeId)) continue
          edges.set(n.nodeId, {
            from: n.nodeId,
            to: p.from,
            snr: Number.isFinite(n.snr) ? n.snr : null,
            time: n.lastRxTime || time,
          })
        }
        this.edges.set(p.from, [...edges.values()])
        trim(this.edges, 128)
        break
      }
      case PortNum.TRACEROUTE_APP: {
        const r = this.trace
        if (
          !r ||
          r.state !== 'waiting' ||
          p.to !== this.me ||
          p.from !== r.to ||
          d.requestId !== r.id
        )
          return
        const m = fromBinary(Mesh.RouteDiscoverySchema, d.payload)
        this.routes.delete(p.from)
        this.routes.set(p.from, {
          forward: path(this.me, p.from, m.route, m.snrTowards, time),
          back: path(p.from, this.me, m.routeBack, m.snrBack, time),
        })
        trim(this.routes, 32)
        this.update(r, 'done')
        break
      }
      case PortNum.WAYPOINT_APP: {
        const w = fromBinary(Mesh.WaypointSchema, d.payload)
        const key = p.channel + '/' + w.id,
          old = this.points.get(key)
        if (!w.id || (old?.lockedTo && old.lockedTo !== p.from) || (old && old.time > time)) return
        if (w.expire && w.expire <= now) this.points.delete(key)
        else if (
          w.latitudeI !== undefined &&
          w.longitudeI !== undefined &&
          Math.abs(w.latitudeI) <= 9e8 &&
          Math.abs(w.longitudeI) <= 18e8
        ) {
          this.points.set(key, {
            from: p.from,
            channel: p.channel,
            id: w.id,
            name: w.name,
            description: w.description,
            icon: w.icon,
            latitude: w.latitudeI / 1e7,
            longitude: w.longitudeI / 1e7,
            expire: w.expire,
            lockedTo: w.lockedTo,
            time,
          })
          trim(this.points, 256)
        }
        break
      }
      case PortNum.RANGE_TEST_APP: {
        const match = /^seq (\d{1,10})$/.exec(new TextDecoder().decode(d.payload))
        if (!match || this.range.some((s) => s.id === p.id && s.from === p.from)) return
        this.range = [
          {
            id: p.id,
            from: p.from,
            seq: Number(match[1]),
            time,
            snr: p.rxSnr,
            rssi: p.rxRssi,
            meters: distance(this.position(this.me), this.position(p.from)),
            hops: p.hopStart >= p.hopLimit && p.hopStart ? p.hopStart - p.hopLimit : null,
          },
          ...this.range.slice(0, 99),
        ]
        break
      }
      case PortNum.STORE_FORWARD_APP: {
        if (p.to !== this.me) return
        const h = this.history
        if (!h || h.state !== 'waiting') return
        const sf = fromBinary(StoreForward.StoreAndForwardSchema, d.payload)
        if (sf.rr === RR.ROUTER_TEXT_DIRECT || sf.rr === RR.ROUTER_TEXT_BROADCAST) {
          // 2.7 restores the original sender and packet id, not the router's.
          // Never treat this copy as authenticated by the original sender.
          const key = p.from + '/' + p.id
          if (
            !h.expected ||
            !p.id ||
            p.from === this.me ||
            sf.variant.case !== 'text' ||
            !sf.variant.value.length ||
            h.received.has(key)
          )
            return
          h.received.add(key)
          deliver({
            ...p,
            to: sf.rr === RR.ROUTER_TEXT_DIRECT ? this.me : BROADCAST_NUM,
            pkiEncrypted: false,
            decoded: { ...d, payload: sf.variant.value, portnum: PortNum.TEXT_MESSAGE_APP },
          })
          this.update(h, h.received.size >= h.expected ? 'done' : 'waiting')
        } else if (p.from === h.to) {
          if (sf.rr === RR.ROUTER_BUSY || sf.rr === RR.ROUTER_ERROR) this.update(h, 'unavailable')
          if (
            sf.rr === RR.ROUTER_HISTORY &&
            sf.variant.case === 'history' &&
            h.expected === undefined
          ) {
            h.expected = Math.min(500, sf.variant.value.historyMessages)
            this.update(h, h.expected ? 'waiting' : 'done')
          }
        }
        break
      }
      default:
        return
    }
    this.rxBytes += d.payload.length
    this.changed()
  }
  close() {
    clearTimeout(this.trace?.timer)
    clearTimeout(this.history?.timer)
  }
}
