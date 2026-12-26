import type { MeshtasticClient } from './client'
import { MeshtasticError } from './client'
import {
  decodeRoutingError,
  encodeAdminPayload,
  PortNum,
  RoutingError,
  type AdminInit,
  type MtPacket,
} from './codec'

/** The radio has a small local queue. Only an ACK from this device confirms a write. */
export class AdminQueue {
  private tail: Promise<unknown> = Promise.resolve()
  private current?: {
    id: number
    finish: (error?: Error, packet?: MtPacket) => void
    response: boolean
  }
  constructor(
    private client: MeshtasticClient,
    private node: () => number,
    private timeout: number,
    private errorCode: (error: number) => string
  ) {}

  send(message: AdminInit, response = false): Promise<MtPacket> {
    const next = this.tail.then(() => this.write(message, response))
    this.tail = next.catch(() => {})
    return next
  }
  private write(message: AdminInit, response: boolean): Promise<MtPacket> {
    if (this.client.isClosed) throw new MeshtasticError('closed')
    const id = crypto.getRandomValues(new Uint32Array(1))[0] || 1
    const payload = encodeAdminPayload(message)
    return new Promise((resolve, reject) => {
      const finish = (error?: Error, p?: MtPacket) => {
        if (this.current?.finish !== finish) return
        clearTimeout(timer)
        this.current = undefined
        if (error) reject(error)
        else resolve(p!)
      }
      const timer = setTimeout(() => finish(new MeshtasticError('timeout')), this.timeout)
      this.current = { id, finish, response }
      void this.client
        .sendPacket({
          to: this.node(),
          id,
          channel: 0,
          portnum: PortNum.ADMIN_APP,
          payload,
          wantResponse: true,
        })
        .catch(() => finish(new MeshtasticError('closed')))
    })
  }
  handle(p: MtPacket): void {
    const c = this.current,
      d = p.decoded
    if (!c || !d || d.requestId !== c.id || p.from !== this.node()) return
    if (d.portnum === PortNum.ROUTING_APP) {
      let error
      try {
        error = decodeRoutingError(d.payload)
      } catch {
        return
      }
      if (error === null) return
      if (error !== RoutingError.NONE)
        return c.finish(new MeshtasticError('rejected', this.errorCode(error)))
      if (!c.response) c.finish(undefined, p)
    } else if (d.portnum === PortNum.ADMIN_APP && c.response) c.finish(undefined, p)
  }
  close(): void {
    this.current?.finish(new MeshtasticError('closed'))
  }
}
