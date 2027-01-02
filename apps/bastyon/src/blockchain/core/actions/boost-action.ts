// Продвижение (буст) поста за PKOIN — транзакция `contentBoost`.
//
// Формат 1:1 с legacy (kit.js `ContentBoost`, actions.js `contentBoost`) и сверен
// с mainnet (буст 540ba509…, блок 4035441):
//   - OP_RETURN: ['contentBoost', hash256(txid поста)];
//   - payload:   { content: txid поста };
//   - выходов на чужие адреса нет: сумма буста остаётся комиссией транзакции
//     (входы − выходы), её нода и считает бустом в `getboostfeed`. Автор поста
//     этих монет не получает.
//
// Нода отказывает, если поста нет или он удалён, если между автором и
// продвигающим блокировка и если аккаунт не зарегистрирован
// (pocketnet.core, consensus/social/BoostContent.hpp).

import { UserError } from '@/helpers/common/user-error'
import { useAuthStore } from '@/blockchain'
import { buildTransaction } from '../transactions/transaction-builder'
import {
  getUnspents,
  filterAvailableUnspents,
  selectAndLockUnspents,
} from '../transactions/unspents-manager'
import { broadcastTransaction } from '../transactions/transaction-sender'
import { executePayment, type PaymentReview } from '../transactions/payment-review'
import { DEFAULT_TX_FEE, toSatoshis, fromSatoshis } from '@nextgen/pocketnet/wallet/amounts'
import { BOOST_MIN_PKOIN } from '@/helpers/content/boost'
import { formatPkoinAmount } from '@/helpers/common/pkoin-formatter'
import { t } from '@/i18n'

const TXID_RE = /^[0-9a-f]{64}$/i

/**
 * Продвигает пост `contentTxid` на `amount` PKOIN. Сверху уходит обычная
 * комиссия сети — 1 сатоши. Возвращает txid буста. `title` — подпись поста
 * в «песочных часах», пока буст ждёт блока.
 */
export async function boostPost(
  contentTxid: string,
  amount: number,
  title?: string,
  review?: PaymentReview
): Promise<string> {
  const authStore = useAuthStore()
  const keyPair = authStore.getKeyPair
  const address = authStore.getUserAddress

  if (!keyPair || !address) throw new UserError(t('boost.errAuthRequired'))
  if (!TXID_RE.test(contentTxid)) throw new UserError(t('boost.errNoPost'))
  if (!Number.isSafeInteger(toSatoshis(amount)) || amount < BOOST_MIN_PKOIN) {
    throw new UserError(t('boost.errMin', { min: formatPkoinAmount(BOOST_MIN_PKOIN) }))
  }

  const total = fromSatoshis(toSatoshis(amount) + toSatoshis(DEFAULT_TX_FEE))
  let unspents = await getUnspents(address, 1, 9999999)
  unspents = filterAvailableUnspents(unspents, false)
  const selected = selectAndLockUnspents(unspents, total)
  if (!selected.length) throw new UserError(t('boost.errInsufficient'))

  const { txid } = await executePayment(
    {
      kind: 'boost',
      sender: address,
      target: contentTxid,
      message: title,
      value: toSatoshis(amount),
      fee: toSatoshis(DEFAULT_TX_FEE),
    },
    selected,
    review ?? {
      current: () => authStore.getUserAddress === address && authStore.getKeyPair === keyPair,
    },
    () =>
      buildTransaction({
        unspents: selected,
        fromAddress: address,
        keyPair,
        serializedData: contentTxid,
        operationType: 'contentBoost',
        // Сдача = входы − буст − комиссия: буст остаётся комиссией транзакции.
        fee: total,
      }),
    (built) =>
      broadcastTransaction({
        hex: built.hex,
        messageData: { content: contentTxid },
        operationType: 'contentBoost',
        pending: { sender: address, postId: contentTxid, amount, ...(title ? { title } : {}) },
      })
  )
  return txid
}
