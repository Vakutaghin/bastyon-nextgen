// Оплата платной подписки на автора.
//
// Как у старого клиента (components/getpaidsubscription): обычный перевод PKOIN
// автору с меткой `a:subscription` в OP_RETURN, комиссию платит подписчик
// (feemode exclude) — автору приходит ровно цена срока. По метке нода находит
// платежи (getfromtotransactions), а клиенты по ним решают, оплачена ли подписка.
// OP_RETURN — первый выход, получатель — второй: нода берёт сумму именно оттуда.

import { executePayment, type PaymentReview } from '../transactions/payment-review'
import { UserError } from '@/helpers/common/user-error'
import { useAuthStore } from '@/blockchain'
import { SUBSCRIPTION_MARKER } from '@/helpers/common/op-return'
import {
  getUnspents,
  filterAvailableUnspents,
  selectAndLockUnspents,
} from '../transactions/unspents-manager'
import { buildTransferTransaction } from '../transactions/transaction-builder'
import { sendTransactionWithMessage } from '../transactions/transaction-sender'
import { AMOUNT_MULTIPLIER } from '@nextgen/pocketnet/wallet/amounts'
import { transferFee } from '@nextgen/pocketnet/wallet/transfer-fee'
import { utf8Length } from '@/helpers/common/op-return'
import { t } from '@/i18n'

/** Платит автору `amount` сатоши за подписку. Возвращает txid. */
export async function payForSubscription(
  authorAddress: string,
  amount: number,
  review?: PaymentReview
): Promise<string> {
  const authStore = useAuthStore()
  const keyPair = authStore.getKeyPair
  const address = authStore.getUserAddress

  if (!keyPair || !address) throw new UserError(t('paidSubscriptions.errAuthRequired'))
  if (!authorAddress || authorAddress === address)
    throw new UserError(t('paidSubscriptions.errSelf'))
  if (!Number.isSafeInteger(amount) || amount <= 0)
    throw new UserError(t('paidSubscriptions.errAmount'))

  const pkoin = amount / AMOUNT_MULTIPLIER
  let unspents = await getUnspents(address, 1, 9999999)
  unspents = filterAvailableUnspents(unspents, false)
  // exclude: комиссия сверху суммы, автору — ровно `amount`.
  // Комиссия от размера: денежный перевод с одним сатоши сеть не принимает.
  const messageBytes = utf8Length(SUBSCRIPTION_MARKER)
  const selected = selectAndLockUnspents(
    unspents,
    pkoin + transferFee({ inputs: 1, outputs: 1, messageBytes })
  ) // лок входов (S6)
  if (!selected.length) throw new UserError(t('paidSubscriptions.errInsufficient'))

  const fee = transferFee({ inputs: selected.length, outputs: 1, messageBytes })
  const { txid } = await executePayment(
    {
      kind: 'subscription',
      sender: address,
      target: authorAddress,
      value: amount,
      fee: Math.round(fee * AMOUNT_MULTIPLIER),
    },
    selected,
    {
      confirm: review?.confirm,
      current: () =>
        authStore.getUserAddress === address &&
        authStore.getKeyPair === keyPair &&
        (!review || review.current()),
    },
    () =>
      buildTransferTransaction({
        unspents: selected,
        fromAddress: address,
        sourceAddresses: [address],
        keyPair,
        outputs: [{ address: authorAddress, amount: pkoin }],
        fee,
        message: SUBSCRIPTION_MARKER,
        feemode: 'exclude',
      }),
    (built) =>
      sendTransactionWithMessage({
        hex: built.hex,
        messageData: built.messageData,
        operationType: 'transaction',
        pending: {
          sender: address,
          kind: 'paidSubscription',
          address: authorAddress,
          amount: pkoin,
        },
      })
  )
  return txid
}
