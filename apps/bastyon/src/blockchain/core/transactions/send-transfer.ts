// Общая сборка и отправка переводов и чаевых. Источник, ключ и проверку
// актуальности операции задает вызывающий код.
import { DUST_VALUE, fromSatoshis, toSatoshis } from '@nextgen/pocketnet/wallet/amounts'
import { executePayment, type PaymentReview } from './payment-review'
import type { KeyPair } from '@/blockchain/types/keys'
import { transferFee } from '@nextgen/pocketnet/wallet/transfer-fee'
import { utf8Length } from '@/helpers/common/op-return'
import {
  getUnspents,
  filterAvailableUnspents,
  selectAndLockUnspents,
  unlockUTXOs,
} from '@/blockchain/core/transactions/unspents-manager'
import { buildTransferTransaction } from '@/blockchain/core/transactions/transaction-builder'
import { sendTransactionWithMessage } from '@/blockchain/core/transactions/transaction-sender'

export type FeeMode = 'include' | 'exclude'

/** Не хватает UTXO на сумму (+ комиссию при exclude). Компонент переводит в i18n. */
export class InsufficientFundsError extends Error {
  constructor() {
    super('Insufficient funds')
    this.name = 'InsufficientFundsError'
  }
}

export class TransferTooSmallError extends Error {}
export interface SendTransferParams {
  review?: PaymentReview
  donation?: boolean
  fromAddress: string
  keyPair: KeyPair
  toAddress: string
  /** Сумма, которую ввёл пользователь (PKOIN). */
  amount: number
  feemode: FeeMode
  message?: string
  fee?: number
}

/**
 * Что получит адресат и сколько нужно набрать входами.
 * include = получатель платит: комиссия вычитается из суммы перевода.
 * exclude = отправитель платит: ищем (сумма + комиссия) в UTXO.
 */
export function computeTransferAmounts(
  amount: number,
  feemode: FeeMode,
  fee: number
): { receiverAmount: number; requiredAmount: number } {
  return {
    receiverAmount:
      feemode === 'include'
        ? fromSatoshis(Math.max(0, toSatoshis(amount) - toSatoshis(fee)))
        : amount,
    requiredAmount:
      feemode === 'exclude' ? fromSatoshis(toSatoshis(amount) + toSatoshis(fee)) : amount,
  }
}

/** Зависимости, подменяемые в тестах (по умолчанию — реальные модули). */
export interface SendTransferDeps {
  getUnspents: typeof getUnspents
  filterAvailableUnspents: typeof filterAvailableUnspents
  selectAndLockUnspents: typeof selectAndLockUnspents
  unlockUTXOs: typeof unlockUTXOs
  buildTransferTransaction: typeof buildTransferTransaction
  sendTransactionWithMessage: typeof sendTransactionWithMessage
}

const defaultDeps: SendTransferDeps = {
  getUnspents,
  filterAvailableUnspents,
  selectAndLockUnspents,
  unlockUTXOs,
  buildTransferTransaction,
  sendTransactionWithMessage,
}

/**
 * Отправляет перевод и возвращает txid с фактической комиссией. Бросает
 * InsufficientFundsError, если входов не хватает; остальные ошибки
 * (сборка/сеть) пробрасываются как есть.
 */
export interface SendTransferResult {
  txid: string
  /** Сколько реально забрала сеть, в сатоши (с учётом сгоревшей сдачи, N1). */
  feePaidSatoshis: number
}

export async function sendTransfer(
  params: SendTransferParams,
  deps: SendTransferDeps = defaultDeps
): Promise<SendTransferResult> {
  if (!Number.isSafeInteger(toSatoshis(params.amount)) || params.amount <= 0)
    throw new TransferTooSmallError()
  const messageBytes = utf8Length((params.message || '').trim())
  let fee = params.fee ?? transferFee({ inputs: 1, outputs: 1, messageBytes })
  if (
    toSatoshis(computeTransferAmounts(params.amount, params.feemode, fee).receiverAmount) <
    toSatoshis(DUST_VALUE)
  )
    throw new TransferTooSmallError()
  let unspents = await deps.getUnspents(params.fromAddress, 1, 9999999)
  unspents = deps.filterAvailableUnspents(unspents, false)

  // Комиссия зависит от размера, размер — от числа входов, а число входов —
  // от суммы с комиссией. Поэтому входы берём по оценке на один вход, затем
  // пересчитываем комиссию по тому, сколько входов набралось, и если их
  // перестало хватать — набираем заново уже под новую сумму. Прежний набор
  // при этом отпускаем: иначе его входы минуту не видел бы следующий перевод.

  let selected = deps.selectAndLockUnspents(
    unspents,
    computeTransferAmounts(params.amount, params.feemode, fee).requiredAmount
  ) // лок входов (P2-5/S6)
  if (!selected.length) throw new InsufficientFundsError()

  for (let pass = 0; params.fee === undefined && pass <= unspents.length; pass++) {
    const byShape = transferFee({ inputs: selected.length, outputs: 1, messageBytes })
    if (byShape <= fee) break
    fee = byShape
    const required = computeTransferAmounts(params.amount, params.feemode, fee).requiredAmount
    const total = selected.reduce((sum, u) => sum + u.amount, 0)
    if (total + 1e-9 >= required) break
    deps.unlockUTXOs(selected)
    selected = deps.selectAndLockUnspents(unspents, required)
    if (!selected.length) throw new InsufficientFundsError()
  }

  const { receiverAmount } = computeTransferAmounts(params.amount, params.feemode, fee)

  if (toSatoshis(receiverAmount) < toSatoshis(DUST_VALUE)) {
    deps.unlockUTXOs(selected)
    throw new TransferTooSmallError()
  }
  const { txid, tx: built } = await executePayment(
    {
      kind: params.donation ? 'donate' : 'transfer',
      sender: params.fromAddress,
      target: params.toAddress,
      message: params.donation ? undefined : params.message?.trim(),
      value: toSatoshis(receiverAmount),
      fee: toSatoshis(fee),
    },
    selected,
    params.review,
    () =>
      deps.buildTransferTransaction({
        unspents: selected,
        fromAddress: params.fromAddress,
        sourceAddresses: [params.fromAddress],
        keyPair: params.keyPair,
        outputs: [{ address: params.toAddress, amount: receiverAmount }],
        fee,
        message: (params.message || '').trim(),
        feemode: params.feemode,
      }),
    (built) =>
      deps.sendTransactionWithMessage({
        hex: built.hex,
        messageData: built.messageData,
        operationType: 'transaction',
        pending: {
          sender: params.fromAddress,
          ...(params.donation ? { kind: 'donate' as const } : {}),
          address: params.toAddress,
          amount: params.amount,
        },
      }),
    deps.unlockUTXOs
  )

  return { txid, feePaidSatoshis: built.feePaidSatoshis }
}
