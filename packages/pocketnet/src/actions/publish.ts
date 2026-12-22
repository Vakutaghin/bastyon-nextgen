import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils'
import { hash256 } from '../account/address'
import { DEFAULT_TX_FEE, DUST_VALUE, toSatoshis, fromSatoshis, type UTXO } from '../wallet/amounts'
import { paymentPlan, type DealPayment } from './payment'
export type { DealPayment, PaymentQuote } from './payment'
import {
  buildDealPayment,
  buildContent,
  usable,
  type ContentSigner,
  type Unspent,
} from '../wallet/content'
import {
  lockUTXOs,
  filterAvailableUnspents,
  selectAndLockUnspents,
  unlockUTXOs,
  outpoint,
} from '../wallet/inputs'
import {
  appActions,
  checkJournal,
  exportAction,
  makeId,
  pending,
  saveAction,
  type AppActionRecord,
} from './journal'
import {
  brtAccountObject,
  brtOfferObject,
  commentObject,
  removeObject,
  upvoteShareObject,
  type LegacyTxObject,
} from './objects'
import type { T_RpcRequestParams } from '../network/types'

export interface PublishPort {
  check(): void
  coins(): Promise<UTXO[]>
  signer(): ContentSigner
  post(request: T_RpcRequestParams): Promise<unknown>
  inspect(txid: string): Promise<unknown>
  announce?(record: AppActionRecord): void
}

function confirmed(tx: Record<string, unknown>) {
  const hash = tx.blockHash ?? tx.blockhash
  return (
    (typeof hash === 'string' && hash.length > 0) ||
    (typeof tx.height === 'number' && tx.height > 0) ||
    (typeof tx.confirmations === 'number' && tx.confirmations > 0)
  )
}
export async function reconcile(r: AppActionRecord, inspect: PublishPort['inspect']) {
  if (!pending(r) || !r.transaction) return r
  try {
    const tx = (await inspect(r.transaction)) as Record<string, unknown> | null
    if (tx?.txid !== r.transaction) return r
    const completed = confirmed(tx)
    return saveAction({
      ...r,
      completed,
      stage: completed ? 'confirmed' : 'waiting',
      updated: Date.now(),
    })
  } catch {
    return r
  }
}

const active = new Map<string, Promise<AppActionRecord>>()
export async function publish(
  application: string,
  owner: string,
  object: LegacyTxObject | DealPayment,
  port: PublishPort
) {
  port.check()
  // Freeze nested fields as well. A live form can change during the UTXO read.
  const obj: LegacyTxObject | DealPayment =
    object.type === 'transaction' ? { ...object } : JSON.parse(JSON.stringify(object))
  const fingerprint = bytesToHex(
    hash256(
      utf8ToBytes(
        JSON.stringify(
          obj.type === 'transaction'
            ? [obj.type, obj.message]
            : [obj.type, obj.serialized, obj.opReturnExtra]
        )
      )
    )
  )
  const key = JSON.stringify([owner, application, fingerprint])
  const previous = active.get(key)
  if (previous && obj.type === 'transaction') throw new Error('payment_pending')
  if (previous) return previous
  async function guarded() {
    if (obj.type === 'transaction' && globalThis.navigator?.locks)
      return await navigator.locks.request('barteron:' + key, run)
    return run()
  }
  const operation = guarded().finally(() => active.delete(key))
  active.set(key, operation)
  return operation

  async function run() {
    function existing() {
      return checkJournal(owner).find(
        (r) =>
          r.application === application &&
          r.type === obj.type &&
          (obj.type === 'transaction'
            ? !r.rejected && r.expObject.message === obj.message
            : pending(r) &&
              (r.fingerprint === fingerprint ||
                (!r.fingerprint && JSON.stringify(r.expObject) === JSON.stringify(obj.alias))))
      )
    }
    const prior = existing()
    if (prior && obj.type === 'transaction') {
      await reconcile(prior, port.inspect)
      throw new Error('payment_pending')
    }
    if (prior) return reconcile(prior, port.inspect)
    const record: AppActionRecord = {
      id: makeId(),
      owner,
      application,
      type: obj.type,
      expObject: obj.type === 'transaction' ? {} : obj.alias,
      fingerprint,
      stage: 'preparing',
      transaction: null,
      added: Date.now(),
      updated: null,
      sent: null,
      completed: false,
      rejected: null,
    }
    const coins = await port.coins()
    port.check()
    const signer = port.signer()
    let selected: UTXO[]
    let build: () => { hex: string; txid: string }
    let message: Record<string, unknown>
    if (obj.type === 'transaction') {
      const first = paymentPlan(owner, coins, signer.script, obj)
      await obj.authorize(Object.freeze(first.quote))
      port.check()
      const fresh = await port.coins()
      port.check()
      if (existing()) throw new Error('payment_pending')
      const plan = paymentPlan(owner, fresh, signer.script, obj)
      if (plan.quote.total !== first.quote.total || plan.quote.received !== first.quote.received)
        throw new Error('payment_changed')
      record.expObject = plan.alias
      message = plan.data
      selected = plan.selected
      lockUTXOs(selected)
      build = () =>
        buildDealPayment(signer, selected, obj.message, obj.to, plan.quote.received, plan.change)
    } else {
      const other = existing()
      if (other) return reconcile(other, port.inspect)
      const valid = filterAvailableUnspents(coins).filter((u) =>
        usable(u as Unspent, signer.script)
      )
      selected = selectAndLockUnspents(valid, DEFAULT_TX_FEE + DUST_VALUE)
      if (!selected.length) throw new Error('actions_noinputs')
      message = obj.message
      build = () => buildContent(signer, selected, obj)
    }
    let sent = false
    try {
      port.check()
      const built = build()
      record.inputs = selected.map(outpoint)
      record.transaction = built.txid
      record.stage = 'sending'
      record.sent = Date.now()
      saveAction(record, true)
      port.check()
      sent = true
      const result = await port.post({
        method: 'sendrawtransactionwithmessage',
        parameters: [built.hex, message, obj.type],
        options: { auth: true, noFailover: true, timeout: 90000 },
      })
      const reply = result as { txid?: string; hash?: string; txId?: string } | null
      const id = typeof result === 'string' ? result : (reply?.txid ?? reply?.hash ?? reply?.txId)
      if (id !== built.txid) throw new Error('unexpected_txid')
      record.stage = 'waiting'
    } catch (error) {
      if (!sent) {
        unlockUTXOs(selected)
        if (
          record.transaction &&
          record.stage === 'sending' &&
          checkJournal(owner).some((r) => r.id === record.id)
        ) {
          saveAction({
            ...record,
            stage: 'cancelled',
            rejected: 'cancel',
            transaction: null,
            sent: null,
            updated: Date.now(),
          })
        }
        throw error
      }
      const e = error as { code?: unknown; message?: unknown } | null
      const code = Number(e?.code ?? error)
      if (
        code === -27 ||
        /already (in (mempool|(?:block )?chain)|known)|txn-already-(known|in-mempool)/i.test(
          String(e?.message ?? error)
        )
      ) {
        record.stage = 'waiting'
      } else if (
        code === -26 ||
        (obj.type !== 'transaction' && Number.isInteger(code) && code > 0 && code < 100)
      ) {
        saveAction({ ...record, stage: 'rejected', rejected: String(code), updated: Date.now() })
        unlockUTXOs(selected)
        throw new Error(String(code))
      } else {
        record.stage = 'unknown'
      }
    }
    record.updated = Date.now()
    const saved = saveAction(record)
    port.announce?.(saved)
    return saved.stage === 'unknown' ? reconcile(saved, port.inspect) : saved
  }
}

export function marketMethods(
  owner: () => string | null,
  send: (obj: LegacyTxObject) => Promise<Record<string, unknown>>
) {
  function user() {
    const address = owner()
    if (!address) throw new Error('not_authenticated')
    return address
  }
  return {
    account: async (data: unknown) => send(brtAccountObject(data, user())),
    offer: async (data: unknown) => send(brtOfferObject(data, user())),
    removeOffer: async ({ hash }: { hash: string }) => send(removeObject(hash)),
    comment: async (data: unknown) => send(commentObject(data)),
    vote: async (data: unknown) => send(upvoteShareObject(data)),
  }
}

export function actionFeed(
  application: string,
  owner: () => string | null,
  inspect: PublishPort['inspect']
) {
  let cursor = 0
  async function actions() {
    const user = owner()
    if (!user) return []
    const open = appActions(user, application).filter(pending)
    if (cursor >= open.length) cursor = 0
    const batch = open.slice(cursor, cursor + 5)
    cursor = cursor + 5 >= open.length ? 0 : cursor + 5
    await Promise.all(batch.map((r) => reconcile(r, inspect)))
    return owner() === user ? appActions(user, application).map(exportAction) : []
  }
  return {
    actions,
    async action(id?: string) {
      const user = owner()
      if (!user || !id) return null
      const record = appActions(user, application).find((r) => r.id === id)
      if (!record) return null
      const current = await reconcile(record, inspect)
      return user === owner() ? exportAction(current) : null
    },
  }
}

// Use the same available outputs as a concurrent wallet payment. Never subtract
// a reservation twice if the node has already removed its output.
export async function marketBalance(
  owner: () => string | null,
  read: (address: string) => Promise<UTXO[]>
) {
  const user = owner()
  if (!user) throw new Error('not_authenticated')
  const coins = await read(user)
  if (owner() !== user) throw new Error('permission_denied')
  checkJournal(user)
  if (!Array.isArray(coins) || coins.some((u) => !Number.isFinite(u?.amount) || u.amount < 0))
    throw new Error('invalid_balance')
  function sum(outputs: UTXO[]) {
    const value = outputs.reduce((n, u) => n + (u.amountSat ?? toSatoshis(u.amount)), 0)
    if (!Number.isSafeInteger(value)) throw new Error('invalid_balance')
    return fromSatoshis(value)
  }
  const actual = sum(filterAvailableUnspents(coins))
  return { actual, total: sum(coins), tempbalance: 0 }
}
