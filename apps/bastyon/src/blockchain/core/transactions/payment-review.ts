import { DUST_VALUE, toSatoshis } from '@nextgen/pocketnet/wallet/amounts'
import type { UTXO } from '@/composables/use-wallet-queries'
import { UserError } from '@/helpers/common/user-error'
import { t } from '@/i18n'
import { NodeRejectError } from './node-reject'
import { BroadcastStatusUnknownError, computeTxidFromHex } from './transaction-sender'
import { filterAvailableUnspents, getUnspents, lockUTXOs, unlockUTXOs } from './unspents-manager'

export interface Payment {
  kind: 'transfer' | 'donate' | 'boost' | 'subscription'
  sender: string
  target: string
  message?: string
  // В сатоши. Для буста value - сумма продвижения, для перевода - выход получателя.
  value: number
  fee: number
}
export interface PaymentQuote extends Payment {
  total: number
  previous?: { txid: string | null }
}
export interface PaymentReview {
  confirm?: (quote: PaymentQuote) => Promise<boolean>
  current: () => boolean
}
export class PaymentCancelled extends Error {}

// На время работы клиента, включая переход со страницы и повторное открытие окна.
const active = new Set<string>()
const uncertain = new Map<string, { txid: string | null }>()

export function paymentQuote(payment: Payment, inputs: UTXO[]): PaymentQuote {
  const sum = inputs.reduce((s, u) => {
    const sat = toSatoshis(u.amount)
    if (
      !Number.isFinite(u.amount) ||
      !Number.isSafeInteger(sat) ||
      sat <= 0 ||
      (u.amountSat != null && u.amountSat !== sat) ||
      (u.address && u.address !== payment.sender)
    )
      throw new UserError(t('wallet.errorLoadBalances'))
    return s + sat
  }, 0)
  const change = sum - payment.value - payment.fee
  if (!Number.isSafeInteger(sum) || !Number.isSafeInteger(change) || change < 0)
    throw new UserError(t('wallet.errorInsufficientFunds'))
  const fee = payment.fee + (change < toSatoshis(DUST_VALUE) ? change : 0)
  return { ...payment, fee, total: payment.value + fee }
}

/** Не держим минутный лок во время чтения. Снова занимаем именно те же
 * входы, иначе и комиссия, и сдача могут отличаться от подтвержденных. */
async function reclaim(sender: string, selected: UTXO[], current: () => boolean) {
  const available = filterAvailableUnspents(await getUnspents(sender, 1, 9999999), false)
  if (!current()) throw new PaymentCancelled()
  const byId = new Map(available.map((u) => [u.txid + ':' + u.vout, u]))
  for (const coin of selected) {
    const fresh = byId.get(coin.txid + ':' + coin.vout)
    if (!fresh || fresh.amount !== coin.amount || fresh.scriptPubKey !== coin.scriptPubKey)
      throw new UserError(t('wallet.inputsChanged'))
  }
  lockUTXOs(selected)
}

export async function executePayment<T extends { hex: string; feePaidSatoshis?: number }>(
  payment: Payment,
  selected: UTXO[],
  review: PaymentReview | undefined,
  build: () => Promise<T>,
  broadcast: (tx: T) => Promise<string>,
  unlock = unlockUTXOs
) {
  const key = [payment.sender, payment.kind, payment.target].join(':')
  let locked = true
  let claimed = false
  let submitted: T | undefined
  try {
    if (active.has(key)) throw new UserError(t('wallet.sending'))
    active.add(key)
    claimed = true
    const quote = paymentQuote(payment, selected)
    if (review && !review.current()) throw new PaymentCancelled()
    if (review?.confirm) {
      unlock(selected)
      locked = false
      if (!(await review.confirm({ ...quote, previous: uncertain.get(key) })) || !review.current())
        throw new PaymentCancelled()
      await reclaim(payment.sender, selected, review.current)
      locked = true
      if (!review.current()) throw new PaymentCancelled()
    }
    const tx = await build()
    if (review && !review.current()) throw new PaymentCancelled()
    if (review && tx.feePaidSatoshis !== undefined && tx.feePaidSatoshis !== quote.fee)
      throw new UserError(t('wallet.inputsChanged'))
    submitted = tx
    const txid = await broadcast(tx)
    uncertain.delete(key)
    return { txid, tx }
  } catch (error) {
    if (!submitted || error instanceof NodeRejectError) {
      if (locked) unlock(selected)
    } else if (review?.confirm) {
      // После отправки даже обрыв соединения может означать успех.
      const unknown =
        error instanceof BroadcastStatusUnknownError
          ? error
          : new BroadcastStatusUnknownError(
              await computeTxidFromHex(submitted.hex).catch(() => null),
              error
            )
      uncertain.set(key, { txid: unknown.txid })
      throw unknown
    }
    throw error
  } finally {
    if (claimed) active.delete(key)
  }
}
