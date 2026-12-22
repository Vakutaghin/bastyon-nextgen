import { toSatoshis, fromSatoshis, DUST_VALUE, type UTXO } from '../wallet/amounts'
import { recipientScript, usable, type Unspent } from '../wallet/content'
import { filterAvailableUnspents, outpoint } from '../wallet/inputs'
import { transferFeeSatoshis } from '../wallet/transfer-fee'

export interface PaymentQuote {
  owner: string
  to: string
  message: string
  received: number
  fee: number
  total: number
}
export interface DealPayment {
  type: 'transaction'
  to: string
  amount: number
  feemode: 'exclude' | 'include'
  message: string
  authorize(quote: PaymentQuote): Promise<void>
}

export function paymentPlan(owner: string, coins: UTXO[], script: string, payment: DealPayment) {
  const { to, amount, feemode, message } = payment
  const value = toSatoshis(amount)
  if (
    !Number.isSafeInteger(value) ||
    value <= 0 ||
    fromSatoshis(value) !== amount ||
    owner === to ||
    !['include', 'exclude'].includes(feemode) ||
    !/^Safe deal [0-9a-f]{26}$/.test(message)
  )
    throw new Error('invalidPayment')
  recipientScript(to)
  const available = filterAvailableUnspents(coins)
    .filter((u) => usable(u as Unspent, script))
    .sort((a, b) => b.amount - a.amount || outpoint(a).localeCompare(outpoint(b)))
  const selected: UTXO[] = []
  const seen = new Set<string>()
  let input = 0
  for (const coin of available.slice(0, 100)) {
    const key = outpoint(coin)
    if (seen.has(key)) throw new Error('badFunding')
    seen.add(key)
    selected.push(coin)
    input += toSatoshis(coin.amount)
    if (!Number.isSafeInteger(input)) throw new Error('badFunding')
    const cost = transferFeeSatoshis({
      inputs: selected.length,
      outputs: 1,
      messageBytes: message.length,
    })
    const received = feemode === 'include' ? value - cost : value
    if (received < toSatoshis(DUST_VALUE)) break
    const rest = input - received - cost
    if (rest < 0) continue
    const change = rest >= toSatoshis(DUST_VALUE) ? rest : 0
    const total = input - change
    const quote = { owner, to, message, received, fee: total - received, total }
    const outputs = [{ address: to, amount: fromSatoshis(received) }]
    return {
      selected,
      quote,
      change,
      alias: { type: 'transaction', message, recievers: outputs, feemode },
      data: {
        source: { v: [owner] },
        reciever: { v: outputs },
        message: { v: message },
        feemode: { v: feemode },
      },
    }
  }
  throw new Error('actions_totalAmountSmaller')
}
