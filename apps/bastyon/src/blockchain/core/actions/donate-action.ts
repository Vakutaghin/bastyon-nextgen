// Чаевые/донат автору поста или комментария.
//
// Механика 1:1 с legacy `components/donate/index.js`: это ОБЫЧНЫЙ перевод PKOIN
// на адрес автора (operationType 'transaction'), отличающийся только маркером в
// message — строкой `'a:donate'`. По ней нода атрибутирует транзакцию как чаевые
// (tip-уведомление + вес доната у контента), а не как обычный перевод.
//
// feemode 'include' (комиссию платит получатель) — тоже как в legacy donate.

import { UserError } from '@/helpers/common/user-error'
import { validateAddress } from '../addresses/address-validator'
import { useAuthStore } from '@/blockchain'
import type { PaymentReview } from '../transactions/payment-review'
import {
  sendTransfer,
  InsufficientFundsError,
  TransferTooSmallError,
} from '../transactions/send-transfer'
import { DONATE_MARKER } from '@/helpers/common/op-return'
import { t } from '@/i18n'

/**
 * Отправляет донат `amount` PKOIN автору `authorAddress`. Возвращает txid.
 * `amount` — это валовая сумма, которую тратит донатер; получатель получит
 * `amount - комиссия` (feemode include).
 */
export async function donateToAuthor(
  authorAddress: string,
  amount: number,
  review?: PaymentReview
): Promise<string> {
  const authStore = useAuthStore()
  const keyPair = authStore.getKeyPair
  const address = authStore.getUserAddress

  if (!keyPair || !address) throw new UserError(t('donate.errAuthRequired'))
  if (!authorAddress) throw new UserError(t('donate.errNoRecipient'))
  if (authorAddress === address) throw new UserError(t('donate.errSelf'))
  if (!validateAddress(authorAddress).isValid) throw new UserError(t('wallet.errorInvalidAddress'))
  try {
    const { txid } = await sendTransfer({
      fromAddress: address,
      keyPair,
      toAddress: authorAddress,
      amount,
      message: DONATE_MARKER,
      feemode: 'include',
      donation: true,
      review: review ?? {
        current: () => authStore.getUserAddress === address && authStore.getKeyPair === keyPair,
      },
    })
    return txid
  } catch (error) {
    if (error instanceof InsufficientFundsError) throw new UserError(t('donate.errInsufficient'))
    if (error instanceof TransferTooSmallError) throw new UserError(t('donate.errAmountTooSmall'))
    throw error
  }
}
