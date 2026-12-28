import type { Transaction } from '@/types/rpc-responses/get-transactions'
import type { PkoinTransferInfo } from './pkoin-transfer'

// Only describe a payment when the inputs agree on the sender and there
// is a single other destination. Never count change or fees as a payment.
export function transactionTransfer(tx: Transaction): PkoinTransferInfo | null {
  if (tx.type !== 1 || !Array.isArray(tx.vin) || !Array.isArray(tx.vout)) return null
  const from = tx.vin[0]?.address
  if (!from || tx.vin.some((input) => input?.address !== from)) return null
  let to = ''
  let units = 0
  for (const output of tx.vout) {
    if (!Number.isFinite(output?.value) || output.value < 0) return null
    if (output.value === 0) continue
    const addresses = output.scriptPubKey?.addresses
    if (!Array.isArray(addresses) || addresses.length !== 1 || !addresses[0]) return null
    const address = addresses[0]
    if (address === from) continue
    if (to && to !== address) return null
    to = address
    units += Math.round(output.value * 1e8)
  }
  if (!to || !Number.isSafeInteger(units) || units <= 0) return null
  return { txid: tx.txid, from, to, amount: units / 1e8 }
}
