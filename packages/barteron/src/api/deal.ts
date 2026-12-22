import type { BarteronApi } from './barteron'
import {
  dealOpReturn,
  SAFE_DEAL_START_HEIGHT,
  type DealParams,
  type DealChain,
} from '../models/safe-deal'
/** The three directions of a deal's money (old `updateStatus`). */
export async function fetchDealTransfers(
  api: BarteronApi,
  deal: DealParams,
  seller: string
): Promise<Omit<DealChain, 'tip'>> {
  const script = dealOpReturn(deal.id)
  const from = SAFE_DEAL_START_HEIGHT
  const [paid, toSeller, toBuyer] = await Promise.all([
    api.transfers(deal.buyer, deal.validator, script, from),
    api.transfers(deal.validator, seller, script, from),
    api.transfers(deal.validator, deal.buyer, script, from),
  ])
  return { paid, toSeller, toBuyer }
}
