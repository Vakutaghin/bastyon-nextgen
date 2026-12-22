import type { User as PcryptoUser } from '@nextgen/messenger/pcrypto'
export * from '@nextgen/messenger/group-encryption'
import { getAddressFromMatrixId, parseProfileKeys } from '../helpers'
import { getPinnedKeys } from '@nextgen/messenger/key-pinning'
import { matrixService } from './matrix-service'

export interface ProfileCacheLike {
  userProfiles: Record<string, { k?: string; id?: number; [k: string]: unknown }>
  fetchProfiles: (addresses: string[]) => Promise<unknown>
}

export interface CollectPcryptoUsersOptions {
  profileCache: ProfileCacheLike
  /** Локальные ключи мессенджера (deriveMessengerKeys). Используются для «me» как fallback. */
  localMessengerKeys: { private: string; public: string }[] | null
}

/**
 * Собирает PcryptoUser[] для шифрования/дешифрования по участникам комнаты.
 * Подтягивает недостающие профили через profileCache.fetchProfiles.
 * Для «me» приоритет — k из профиля, fallback — локальные ключи.
 */
export async function collectPcryptoUsers(
  memberIds: string[],
  opts: CollectPcryptoUsersOptions
): Promise<PcryptoUser[]> {
  const myMatrixId = matrixService.getClient()?.getUserId()
  const addressesToFetch: string[] = []

  for (const memberId of memberIds) {
    const address = getAddressFromMatrixId(memberId)
    if (address && !opts.profileCache.userProfiles[address]) addressesToFetch.push(address)
  }
  const myAddress = myMatrixId ? getAddressFromMatrixId(myMatrixId) : null
  if (myAddress && !opts.profileCache.userProfiles[myAddress]) addressesToFetch.push(myAddress)

  if (addressesToFetch.length > 0) await opts.profileCache.fetchProfiles(addressesToFetch)

  const users: PcryptoUser[] = []
  for (const memberId of memberIds) {
    const address = getAddressFromMatrixId(memberId)
    const isMe = !!myMatrixId && memberId === myMatrixId

    if (isMe) {
      if (address && opts.profileCache.userProfiles[address]?.k) {
        users.push({
          id: memberId,
          keys: parseProfileKeys(opts.profileCache.userProfiles[address].k as string),
          dbId: opts.profileCache.userProfiles[address].id,
        })
        continue
      }
      if (opts.localMessengerKeys) {
        users.push({
          id: memberId,
          keys: opts.localMessengerKeys.map((k) => k.public),
          dbId:
            address && opts.profileCache.userProfiles[address]
              ? opts.profileCache.userProfiles[address].id
              : undefined,
        })
        continue
      }
    }

    if (address && opts.profileCache.userProfiles[address]?.k) {
      const published = opts.profileCache.userProfiles[address].k as string
      users.push({
        id: memberId,
        keys: parseProfileKeys(peerKeys(myAddress, address, published)),
        dbId: opts.profileCache.userProfiles[address].id,
      })
    }
  }
  return users
}

/**
 * Ключи собеседника — закреплённые при первом контакте (TOFU, key-pinning),
 * пока пользователь не принял новые. Раньше при смене ключей чат только
 * предупреждал, а шифровал уже новыми: если их подменила нода, посредник читал
 * всё, что писалось под предупреждением.
 */
function peerKeys(owner: string | null, peer: string, published: string): string {
  return (owner && getPinnedKeys(owner, peer)) || published
}
