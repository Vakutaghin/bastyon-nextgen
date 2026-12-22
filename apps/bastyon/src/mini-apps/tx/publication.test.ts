// @vitest-environment node
import { afterEach, beforeEach, it, expect, vi } from 'vitest'
import { recover, type Identity } from '@nextgen/pocketnet/account/keys'
import {
  actionFeed,
  publish,
  marketBalance,
  type PublishPort,
} from '@nextgen/pocketnet/actions/publish'
import {
  brtAccountObject,
  brtOfferObject,
  removeObject,
  commentObject,
  upvoteShareObject,
} from '@nextgen/pocketnet/actions/objects'
import { memStorage } from '@/blockchain/storage/vault/test-mem-storage'
import { appActions, recordSentAction, _resetAppActionsForTests } from './app-actions'
import { sendTransfer } from '@/blockchain/core/transactions/send-transfer'
import {
  filterAvailableUnspents,
  selectAndLockUnspents,
  unlockUTXOs,
} from '@/blockchain/core/transactions/unspents-manager'
import type { UTXO } from '@nextgen/pocketnet/wallet/amounts'
import type { KeyPair } from '@/blockchain/types/keys'

vi.mock('@/i18n', () => ({ t: (key: string) => key }))
vi.mock('@/helpers/api/request', () => ({
  rpcCall: vi.fn(),
  rpcCallWithAuth: vi.fn(),
  getByPRC: vi.fn(),
}))

const app = 'barteron.pocketnet.app'
const root = 'ab'.repeat(32)
let user: Identity
let coins: UTXO[]
let port: PublishPort
const key = () => 'BST_MINIAPP_ACTIONS_' + user.address
const send = (obj = removeObject(root)) => publish(app, user.address, obj, port)
const journal = () => appActions(user.address, app)
const wallet = () =>
  sendTransfer(
    {
      fromAddress: user.address,
      toAddress: 'PTestRecipient',
      amount: 0.001,
      feemode: 'include',
      keyPair: {} as KeyPair,
    },
    {
      getUnspents: async () => coins,
      selectAndLockUnspents,
      filterAvailableUnspents,
      unlockUTXOs,
      buildTransferTransaction: vi.fn(),
      sendTransactionWithMessage: vi.fn(),
    }
  )
beforeEach(async () => {
  vi.stubGlobal('localStorage', memStorage())
  user = await recover('abandon '.repeat(11) + 'about')
  coins = [
    { txid: 'cd'.repeat(32), amount: 0.1, vout: 0, scriptPubKey: user.script, confirmations: 20 },
  ]
  port = {
    check: vi.fn(),
    signer: () => user,
    coins: vi.fn(async () => coins),
    post: vi.fn(async () => {
      throw new Error('timeout')
    }),
    inspect: vi.fn(async () => null),
  }
})
afterEach(() => {
  unlockUTXOs(coins)
  _resetAppActionsForTests()
  user.destroy()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('deduplicates concurrent sends and a lost receipt across restart, holds funds past both timers', async () => {
  vi.useFakeTimers()
  const [a, b] = await Promise.all([send(), send()])
  expect(a.id).toBe(b.id)
  expect(a.stage).toBe('unknown')
  expect(a.transaction).toMatch(/^[0-9a-f]{64}$/)
  expect(port.post).toHaveBeenCalledTimes(1)
  expect(localStorage.getItem(key())).not.toMatch(/signature|secret|privateKey|hex|pubkey/i)
  vi.advanceTimersByTime(90_000_000)
  _resetAppActionsForTests()
  const resumed = await send()
  expect(resumed.id).toBe(a.id)
  expect(port.post).toHaveBeenCalledTimes(1)
  expect(filterAvailableUnspents(coins)).toEqual([])
  expect(await marketBalance(() => user.address, port.coins)).toMatchObject({
    actual: 0,
    total: 0.1,
  })
  await expect(wallet()).rejects.toThrow('Insufficient funds')
  const feed = actionFeed(
    app,
    () => user.address,
    async (txid) => ({ txid, confirmations: 1 })
  )
  expect(await feed.actions()).toMatchObject([
    { id: a.id, transaction: a.transaction, completed: true },
  ])
})
it('blocks a stale wallet selection while a POST is pending and releases it on proven refusal', async () => {
  port.post = vi.fn(async () => {
    expect(journal()[0]?.stage).toBe('sending')
    expect(selectAndLockUnspents(coins, 0.001)).toEqual([])
    await expect(wallet()).rejects.toThrow('Insufficient funds')
    throw { code: -26 }
  })
  await expect(send()).rejects.toThrow('-26')
  expect(journal()[0]).toMatchObject({ stage: 'rejected', rejected: '-26' })
  expect(filterAvailableUnspents(coins)).toEqual(coins)
})
it('does not write after a revoked permission, a failed read or a wallet reservation', async () => {
  const read = port.coins
  port.coins = async () => {
    throw new Error('timeout')
  }
  await expect(send()).rejects.toThrow('timeout')
  port.coins = async () => {
    port.check = () => {
      throw new Error('permission')
    }
    return read()
  }
  await expect(send()).rejects.toThrow('permission')
  port.check = vi.fn()
  port.coins = read
  selectAndLockUnspents(coins, 0.001)
  await expect(send()).rejects.toThrow('actions_noinputs')
  expect(journal()).toEqual([])
  expect(port.post).not.toHaveBeenCalled()
})
it('fails closed when storage is unavailable or corrupt', async () => {
  localStorage.setItem(key(), '{')
  await expect(send()).rejects.toThrow('journal_storage')
  localStorage.clear()
  vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
    throw new Error('full')
  })
  await expect(send()).rejects.toThrow('journal_storage')
  expect(port.post).not.toHaveBeenCalled()
  expect(journal()).toEqual([])
  expect(filterAvailableUnspents(coins)).toEqual(coins)
})
it('never evicts unresolved actions at 200, and rechecks legacy expiry', () => {
  const first = recordSentAction({
    owner: user.address,
    application: app,
    type: 'comment',
    expObject: {},
    transaction: root,
  })
  localStorage.setItem(
    key(),
    JSON.stringify([{ ...first, rejected: 'notconfirmed', added: 1, updated: 1 }])
  )
  for (let i = 0; i < 205; i++)
    recordSentAction({ ...first, transaction: i.toString(16).padStart(64, '0') })
  _resetAppActionsForTests()
  expect(journal()).toHaveLength(206)
  expect(journal()[0]).toMatchObject({ id: first.id, stage: 'unknown', rejected: null })
})
it('builds profile 104, photo offer 211, edit, withdraw, renewal, review, rating and deletion', async () => {
  const offer = {
    caption: 'Test',
    language: 'ru',
    description: 'Example',
    images: ['https://pocketnet.app:8092/i/demo.jpg'],
    price: 123,
    currencyPrice: { currency: 'RUB', price: '12.30' },
    geohash: 'ucfv0',
    tag: 17,
    tags: [10],
    condition: 'new',
    published: 'published',
  }
  const address = user.address
  let i = 0
  port.coins = async () => [{ ...coins[0]!, vout: ++i }]
  port.post = vi.fn(async (req) => {
    expect(req.options?.noFailover).toBe(true)
    const record = journal().slice(-1)[0]!
    expect(req.parameters[2]).toBe(record.type)
    return record.transaction
  })
  const profile = await send(brtAccountObject({ tags: [10] }, address))
  expect(profile.type).toBe('brtaccount')
  const hash = (await send(brtOfferObject(offer, address))).transaction!
  for (const change of [
    { caption: 'Edited' },
    { published: 'withdrawed' },
    { published: 'published' },
  ]) {
    const obj = brtOfferObject({ ...offer, ...change, hash }, address)
    expect(obj.message.s2).toBe(hash)
    await send(obj)
  }
  await send(commentObject({ postid: root, msgparsed: { message: 'Test' } }))
  await send(upvoteShareObject({ share: root, value: 5, vsaddress: 'PSeller' }))
  await send(removeObject(hash))
  expect(port.post).toHaveBeenCalledTimes(8)
  expect(journal().every((r) => r.stage === 'waiting')).toBe(true)
  for (const bad of [
    { hash: 'z'.repeat(64) },
    { price: 3.5 },
    { currencyPrice: { currency: 'RUB', price: 'oops' } },
    { tag: null },
    { images: ['data:image/png;base64,abc'] },
  ]) {
    expect(() => brtOfferObject({ ...offer, ...bad }, address)).toThrow()
  }
  for (let vout = 1; vout <= i; vout++) unlockUTXOs([{ ...coins[0]!, vout }])
})

it('reconciles a wrong receipt and ignores a different txid in a block', async () => {
  port.post = vi.fn(async () => root)
  port.inspect = vi.fn(async () => ({ txid: root, confirmations: 12 }))
  const uncertain = await send()
  expect(uncertain.stage).toBe('unknown')
  port.inspect = vi.fn(async (txid: string) => ({ txid, confirmations: 0 }))
  const found = await send()
  expect(found).toMatchObject({
    id: uncertain.id,
    transaction: uncertain.transaction,
    stage: 'waiting',
  })
  expect(port.post).toHaveBeenCalledTimes(1)
})
it('cancels before POST if the owner changes after persistence and keeps the original owner after POST', async () => {
  const allowed = port.check
  port.check = () => {
    if (journal().some((r) => r.stage === 'sending')) throw new Error('cancel')
  }
  await expect(send()).rejects.toThrow('cancel')
  expect(port.post).not.toHaveBeenCalled()
  expect(journal()[0]).toMatchObject({ stage: 'cancelled', transaction: null })
  expect(filterAvailableUnspents(coins)).toEqual(coins)
  port.check = allowed
  const owner = user.address
  let current = owner
  port.post = vi.fn(async () => {
    current = 'PSecondAccount'
    return journal()[1]!.transaction
  })
  await send()
  expect(appActions(current, app)).toEqual([])
  expect(journal()[1]).toMatchObject({ owner, stage: 'waiting' })
})
it('does not infer a refusal from a network failure while reconciling an interrupted POST', async () => {
  const action = await send()
  localStorage.setItem(key(), JSON.stringify([{ ...action, stage: 'sending' }]))
  _resetAppActionsForTests()
  const feed = actionFeed(
    app,
    () => user.address,
    async () => {
      throw new Error('offline')
    }
  )
  expect(await feed.action(action.id)).toMatchObject({ stage: 'unknown', rejected: null })
  expect((await send()).transaction).toBe(action.transaction)
  expect(port.post).toHaveBeenCalledTimes(1)
})

const destination = 'PMdhZ1gvZXAXmQ6z5ghHz86arfXorxNYgX'
const transfer = () => ({
  type: 'transaction' as const,
  to: destination,
  amount: 0.08,
  feemode: 'exclude' as const,
  message: 'Safe deal ' + 'a'.repeat(24) + '01',
  authorize: vi.fn(async () => {}),
})
it('quotes exact debit and legacy OP_RETURN, guards both decisions even after restart and expiry', async () => {
  vi.useFakeTimers()
  const pay = transfer()
  const first = publish(app, user.address, pay, port)
  await expect(publish(app, user.address, { ...pay, feemode: 'include' }, port)).rejects.toThrow(
    'payment_pending'
  )
  const result = await first
  expect(pay.authorize).toHaveBeenCalledWith({
    to: destination,
    owner: user.address,
    received: 8000000,
    fee: 1000,
    total: 8001000,
    message: pay.message,
  })
  expect(result.stage).toBe('unknown')
  const [req] = vi.mocked(port.post).mock.calls[0]!
  const [hex, body, type] = req.parameters!
  expect(type).toBe('transaction')
  expect(body).toMatchObject({
    message: { v: pay.message },
    reciever: { v: [{ address: destination, amount: 0.08 }] },
  })
  const bytes = Buffer.from(String(hex), 'hex')
  const pos = 9 + 36
  const outputs = pos + 1 + bytes[pos]! + 4
  expect(bytes[outputs]).toBe(3)
  const script = Buffer.from('6a24' + Buffer.from(pay.message).toString('hex'), 'hex')
  expect(bytes.subarray(outputs + 10, outputs + 10 + script.length)).toEqual(script)
  expect(bytes.readBigUInt64LE(outputs + 10 + script.length)).toBe(8000000n)
  expect(bytes.readBigUInt64LE(outputs + 10 + script.length + 34)).toBe(1999000n)
  vi.advanceTimersByTime(90000000)
  _resetAppActionsForTests()
  await expect(publish(app, user.address, { ...pay, amount: 0.02 }, port)).rejects.toThrow(
    'payment_pending'
  )
  expect(filterAvailableUnspents(coins)).toEqual([])
  await actionFeed(
    app,
    () => user.address,
    async (txid) => ({ txid, height: 4000000 })
  ).actions()
  vi.advanceTimersByTime(90000000)
  _resetAppActionsForTests()
  expect(journal()).toEqual([])
  await expect(publish(app, user.address, { ...pay, feemode: 'include' }, port)).rejects.toThrow(
    'payment_pending'
  )
  expect(port.post).toHaveBeenCalledTimes(1)
  expect(pay.authorize).toHaveBeenCalledTimes(1)
})
it('deducts the network fee on refund and includes dust in the confirmed debit', async () => {
  const refund = { ...transfer(), feemode: 'include' as const, amount: 0.09999999 }
  await publish(app, user.address, refund, port)
  expect(refund.authorize).toHaveBeenCalledWith(
    expect.objectContaining({ received: 9998999, fee: 1001, total: 10000000 })
  )
})
it('cannot sign on cancellation, insufficient funds, changed fee or missing journal', async () => {
  const pay = transfer()
  const sign = vi.spyOn(user, 'signDigest')
  await expect(publish(app, user.address, { ...pay, amount: 1 }, port)).rejects.toThrow(
    'actions_totalAmountSmaller'
  )
  expect(pay.authorize).not.toHaveBeenCalled()
  pay.authorize.mockRejectedValueOnce(new Error('cancel'))
  await expect(publish(app, user.address, pay, port)).rejects.toThrow('cancel')
  pay.authorize.mockImplementationOnce(async () => {
    coins[0]!.amount = 0.08001001
  })
  await expect(publish(app, user.address, pay, port)).rejects.toThrow('payment_changed')
  localStorage.setItem(key(), 'broken')
  await expect(publish(app, user.address, pay, port)).rejects.toThrow('journal_storage')
  expect(sign).not.toHaveBeenCalled()
  expect(port.post).not.toHaveBeenCalled()
})
