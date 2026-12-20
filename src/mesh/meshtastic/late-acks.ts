import type { MtSendUpdate } from './session'

// A timeout ends automatic sending. Keep only the short-lived receipt callback,
// never a packet to retransmit. A different node or an implicit ACK cannot confirm delivery.
export class LateAcks {
  private readonly waiting = new Map<
    number,
    {
      peer: number
      update: (u: MtSendUpdate) => void
      timer: ReturnType<typeof setTimeout>
    }
  >()

  watch(id: number, peer: number, update: (u: MtSendUpdate) => void) {
    this.forget(id)
    this.waiting.set(id, { peer, update, timer: setTimeout(() => this.forget(id), 10 * 60_000) })
  }

  confirm(id: number, from: number) {
    const item = this.waiting.get(id)
    if (!item || item.peer !== from) return
    this.forget(id)
    item.update({ status: 'delivered', packetId: id })
  }

  forget(id: number) {
    const item = this.waiting.get(id)
    if (!item) return
    clearTimeout(item.timer)
    this.waiting.delete(id)
  }

  clear() {
    for (const id of this.waiting.keys()) this.forget(id)
  }
}
