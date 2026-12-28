import { expect, it } from 'vitest'
import type { Transaction } from '@/types/rpc-responses/get-transactions'
import { transactionTransfer } from './transaction-transfer'

const output = (value: number, ...addresses: string[]) => ({
  n: 0,
  value,
  scriptPubKey: { addresses, hex: '' },
})
const tx: Transaction = {
  type: 1,
  txid: 'a'.repeat(64),
  blockHash: 'b'.repeat(64),
  height: 90,
  nTime: 900,
  vin: [0, 1].map((vout) => ({ txid: 'c'.repeat(64), vout, address: 'sender' })),
  vout: [output(0, ''), output(3, 'sender'), output(0.1, 'recipient'), output(0.2, 'recipient')],
}

it('sums only payments to the recipient in integer units, ignoring change and data', () => {
  expect(transactionTransfer(tx)).toEqual({
    txid: tx.txid,
    amount: 0.3,
    from: 'sender',
    to: 'recipient',
  })
})

it('does not present ambiguous transfers or other transaction types as payments', () => {
  for (const override of [
    { type: 200 },
    { vin: [] },
    { vin: [...tx.vin, { txid: 'd', vout: 0 }] },
    { vin: [...tx.vin, { txid: 'd', vout: 0, address: 'other' }] },
    { vout: [output(1, 'sender')] },
    { vout: [output(1, 'first', 'second')] },
    { vout: [...tx.vout, output(1, 'other')] },
    { vout: [...tx.vout, output(1)] },
  ])
    expect(transactionTransfer({ ...tx, ...override })).toBeNull()
})
