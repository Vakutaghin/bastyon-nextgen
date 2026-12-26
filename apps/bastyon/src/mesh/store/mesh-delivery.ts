import { meshAPI } from '@/db/apis/mesh-api'
import type { MeshDialogRecord, MeshMessageRecord } from '@/db/types'

// Only a definite refusal is safe to retry silently. This also covers older
// records with no error code after MeshCore exhausted its ACK attempts.
const refused = new Set([
  'not_connected',
  'not_supported',
  'no_dialog',
  'not_in_contacts',
  'channel_not_found',
  'key_changed',
  'too_large',
  'too_long',
  'rejected',
  'disabled',
  'no_key',
  'radio_off',
  'queue_full',
  'air_limit',
  'rns_not_running',
  'rns_too_large',
  'rns_unknown_destination',
  'rns_no_propagation_node',
  'rns_stamp_too_expensive',
])

export function unknownDelivery(m: Pick<MeshMessageRecord, 'status' | 'error'>): boolean {
  return m.status === 'failed' && (!m.error || !refused.has(m.error))
}

export function recoverInterrupted(d: MeshDialogRecord, list: MeshMessageRecord[]) {
  for (const m of list) {
    // A direct radio send waits for ACK even after the local radio accepted it.
    // A channel, relay or propagation node may legitimately end at "sent".
    const awaitingAck =
      m.status === 'sent' && d.network !== 'lxmf' && d.kind !== 'channel' && !m.relayed
    if (!m.mine || (m.status !== 'sending' && !awaitingAck)) continue
    m.status = 'failed'
    m.error = 'delivery_unknown'
    void meshAPI.updateMessage(m.id, { status: m.status, error: m.error })
  }
}
