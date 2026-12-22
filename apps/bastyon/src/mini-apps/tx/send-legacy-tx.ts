import { useAuthStore } from '@/blockchain/store/auth-store'
import { getUnspents } from '@/blockchain/core/transactions/unspents-manager'
import { notifyTransactionBroadcast } from '@/blockchain/core/transactions/broadcast-events'
import { signRequest } from '@/blockchain/api/request-signer'
import { rpcCall } from '@/helpers/api/request'
import {
  publish,
  type DealPayment,
  marketMethods,
  actionFeed,
  marketBalance,
} from '@nextgen/pocketnet/actions/publish'
import { exportAction } from './app-actions'
import { signerFromPair } from '@nextgen/pocketnet/wallet/content'
import type { LegacyTxObject } from '@nextgen/pocketnet/actions/objects'
import { barteron } from '@nextgen/barteron/identity'

const inspect = (txid: string) =>
  rpcCall({
    method: 'getrawtransaction',
    parameters: [txid, 1],
    options: { auth: false, timeout: 15000 },
    cachehash: txid + '-' + Date.now(),
  })

export async function sendLegacyTx(
  obj: LegacyTxObject | DealPayment,
  pending: { title: string },
  application: string,
  allowed: () => boolean
) {
  const auth = useAuthStore()
  const owner = auth.getUserAddress
  const epoch = auth.accountEpoch
  if (!owner || !auth.getKeyPair || application !== barteron.id)
    throw new Error('required_authorization')
  function check() {
    if (
      auth.accountEpoch !== epoch ||
      auth.getUserAddress !== owner ||
      !auth.getKeyPair ||
      !allowed()
    )
      throw new Error('permission_denied')
  }
  const action = await publish(application, owner, obj, {
    check,
    inspect,
    coins: () => getUnspents(owner, 1),
    signer: () => signerFromPair(owner, auth.getKeyPair!.ecPair),
    post: (request) => rpcCall(signRequest(request, auth.getKeyPair, owner)),
    announce(r) {
      if (r.transaction && auth.getUserAddress === owner)
        notifyTransactionBroadcast({ txid: r.transaction, operationType: r.type, meta: pending })
    },
  })
  check()
  return action
}

export function embeddedPublications(
  owner: () => string | null,
  track: (action: Record<string, unknown>) => void
) {
  const feed = actionFeed(barteron.id, owner, inspect)
  const submit = async (obj: LegacyTxObject | DealPayment) => {
    const user = owner()
    if (!user) throw new Error('required_authorization')
    const action = exportAction(
      await sendLegacyTx(obj, { title: barteron.name }, barteron.id, () => owner() === user)
    )
    track(action)
    return action
  }
  return {
    methods: marketMethods(owner, submit),
    payment: submit,
    feed,
    balance: () => marketBalance(owner, (address) => getUnspents(address, 1)),
  }
}
