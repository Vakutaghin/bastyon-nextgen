import { shallowRef } from 'vue'
import { BarteronApi } from '../api/barteron'
import { fetchDealTransfers } from '../api/deal'
import { isBanned } from '../config/ban'
import type { BarteronHost, HostAction } from '../contracts'
import { isOfferActive } from '../models/offer'
import { isJsonObject } from '../models/tx'
import {
  dealConflict,
  dealState,
  feeVariantOf,
  moneyFromPayment,
  parseDealQuery,
  paymentMessage,
} from '../models/safe-deal'

type Quote = NonNullable<NonNullable<BarteronHost['dealWallet']>['quote']>
interface Payment {
  type: 'transaction'
  message: string
  to: string
  amount: number
  feemode: 'include' | 'exclude'
  authorize(quote: Quote): Promise<void>
}

// Only wired by the two local hosts. No generic transfer, saved permission or signature API.
export function createDealWallet(
  host: () => BarteronHost,
  owner: () => string | null,
  submit: (request: Payment) => Promise<HostAction>
) {
  const quote = shallowRef<Quote | null>(null)
  let resolve: ((ok: boolean) => void) | undefined
  let visit = 0
  function answer(ok: boolean) {
    if (!ok) visit++
    resolve?.(ok)
    resolve = undefined
    quote.value = null
  }
  async function pay(payload: unknown) {
    const started = visit
    const me = owner()
    if (
      !me ||
      !isJsonObject(payload) ||
      !isJsonObject(payload.deal) ||
      !Array.isArray(payload.recievers) ||
      payload.recievers.length !== 1
    )
      throw new Error('invalidPayment')
    const { params, problem } = parseDealQuery(payload.deal)
    const { seller, feemode, message } = payload
    const receiver: unknown = payload.recievers[0]
    if (
      problem ||
      !params ||
      typeof seller !== 'string' ||
      !seller ||
      dealConflict(params, seller) ||
      message !== paymentMessage(params.id) ||
      !isJsonObject(receiver) ||
      typeof receiver.address !== 'string' ||
      typeof receiver.amount !== 'number' ||
      !(receiver.amount > 0) ||
      (feemode !== 'include' && feemode !== 'exclude')
    )
      throw new Error('invalidPayment')
    const { address: to, amount } = receiver
    const buyer = me === params.buyer
    const refund = me === params.validator && to === params.buyer
    if (
      (buyer ? to !== params.validator : me !== params.validator || (!refund && to !== seller)) ||
      feemode !== (refund ? 'include' : 'exclude')
    )
      throw new Error('invalidPayment')
    const api = new BarteronApi(host())
    const verify = async () => {
      const [[offer], transfers, tip] = await Promise.all([
        api.offersByIds([params.offer], { withBanned: true }),
        fetchDealTransfers(api, params, seller),
        api.chainHeight(),
      ])
      if (started !== visit) throw new Error('cancel')
      if (owner() !== me) throw new Error('permission_denied')
      const state = dealState({ ...transfers, tip })
      if (
        !offer ||
        offer.address !== seller ||
        state.paying ||
        state.status !== (buyer ? '1' : '2')
      )
        throw new Error('payment_changed')
      if (buyer) {
        if (isBanned(seller) || !isOfferActive(offer)) throw new Error('payment_changed')
      } else {
        const payout = moneyFromPayment(
          state.paid,
          Number(params.fee),
          feeVariantOf(offer)
        ).toSeller
        if (amount !== (refund ? state.paid : payout)) throw new Error('payment_changed')
      }
    }
    await verify()
    return submit({
      type: 'transaction',
      to,
      amount,
      feemode,
      message,
      async authorize(details) {
        if (started !== visit) throw new Error('cancel')
        if (
          quote.value ||
          owner() !== me ||
          details.owner !== me ||
          details.to !== to ||
          details.message !== message
        )
          throw new Error('permission_denied')
        const approved = await new Promise<boolean>((done) => {
          resolve = done
          quote.value = details
        })
        if (!approved) throw new Error('cancel')
        await verify()
      },
    })
  }
  return {
    get quote() {
      return quote.value
    },
    answer,
    pay,
  }
}
