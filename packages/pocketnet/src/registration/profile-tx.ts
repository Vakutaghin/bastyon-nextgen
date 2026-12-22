import type { Identity } from '../account/keys'
import { serializeUserInfo, exportUserInfo } from './user-info'
import { buildContent, usable as owned, type Unspent } from '../wallet/content'
import { DEFAULT_TX_FEE, DUST_VALUE, toSatoshis } from '../wallet/amounts'
export type { Unspent }

export function usable(u: Unspent, script: string) {
  return (
    owned(u, script) && toSatoshis(u.amount) >= toSatoshis(DUST_VALUE) + toSatoshis(DEFAULT_TX_FEE)
  )
}
export function buildProfileTx(identity: Identity, u: Unspent, name: string, language: string) {
  if (!usable(u, identity.script)) throw new Error('badFunding')
  const profile = { name, language, keys: identity.messengerKeys() }
  return {
    ...buildContent(identity, [u], { type: 'userInfo', serialized: serializeUserInfo(profile) }),
    message: exportUserInfo(profile),
  }
}
