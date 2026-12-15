// Загрузка списка аккаунтов с обогащением профилями через RPC getuserprofile.
// Для текущего пользователя данные берутся напрямую из стора без RPC (свежие в памяти).

import { rpcEndpoints } from '@/helpers/api/rpc-endpoints'
import { getByPRCWithAuth } from '@/helpers/api/request'
import { resolveAvatarUrl } from '@/helpers/common/avatar-resolver'
import { isUserVerified } from '@/helpers/profile/is-user-verified'
import { userMark } from '@/helpers/profile/user-mark'
import type { Address } from '@/blockchain/types/addresses'
import type { UserProfile, GetUserProfileResponse } from '@/types/rpc-responses/user-get'
import type { AccountInfo } from '@/blockchain/types/auth'
import type { AccountDisplayInfo } from '../account-types'

type AccountSummary = Pick<AccountInfo, 'address' | 'name'>
interface LoadAccountsContext {
  accountsInfo: AccountSummary[]
  currentAddress: Address | null
  currentUserProfile: UserProfile | null
}

/** Маппит профиль (или null) в AccountDisplayInfo с учётом fallback'ов. */
function buildDisplayInfo(
  acc: AccountSummary,
  profile: UserProfile | null,
  loading: boolean
): AccountDisplayInfo {
  if (!profile) {
    return {
      address: acc.address,
      name: acc.name || null,
      avatar: null,
      balance: null,
      loading,
      verified: isUserVerified(null, acc.address),
      mark: userMark(null, acc.address),
    }
  }
  return {
    address: acc.address,
    name: profile.name || acc.name || null,
    avatar: resolveAvatarUrl(profile) ?? null,
    balance: profile.balance ?? null,
    loading: false,
    verified: isUserVerified(profile, acc.address),
    mark: userMark(profile, acc.address),
  }
}

const freshCacheHash = (): string =>
  Date.now().toString(36) + Math.random().toString(36).substring(2)

/**
 * Загружает аккаунты + их профили. Возвращает массив для прямой подстановки в state.
 * Для текущего пользователя профиль из стора используется без RPC; для остальных —
 * один батч-запрос getuserprofile.
 *
 * При ошибке RPC возвращает аккаунты без профилей (loading: false).
 */
export async function loadAccounts(ctx: LoadAccountsContext): Promise<AccountDisplayInfo[]> {
  const { accountsInfo, currentAddress, currentUserProfile } = ctx

  // Профиль из стора используем для текущего аккаунта ТОЛЬКО если он реально
  // принадлежит этому адресу. При «Добавить аккаунт» signIn переключает адрес на
  // новый, но профиль в сторе ещё прежний (fetchUserState идёт в фоне) — без этой
  // проверки новый аккаунт отрисовывался бы с данными старого (дубликат).
  const canUseStoreProfile = (addr: Address): boolean =>
    addr === currentAddress && !!currentUserProfile && currentUserProfile.address === addr

  // Первичная сборка списка: для текущего юзера — из стора, остальные — с loading: true.
  const accounts: AccountDisplayInfo[] = accountsInfo.map((acc) =>
    canUseStoreProfile(acc.address)
      ? buildDisplayInfo(acc, currentUserProfile, false)
      : buildDisplayInfo(acc, null, true)
  )

  // RPC только для тех, чьи профили ещё не загружены.
  const addressesToFetch = accountsInfo
    .map((acc) => acc.address)
    .filter((addr) => !canUseStoreProfile(addr))

  if (addressesToFetch.length === 0) return accounts

  try {
    const response = (await getByPRCWithAuth({
      method: rpcEndpoints.getUserProfile,
      // Лёгкие профили: здесь нужны имя и аватар.
      parameters: [addressesToFetch, '1'],
      cachehash: freshCacheHash(),
      options: { auth: false },
    })) as GetUserProfileResponse

    if (response.result === 'success' && response.data) {
      return accounts.map((acc) => {
        const profile = response.data.find((p) => p && p.address === acc.address)
        if (profile) {
          // Сохраняем acc.name как fallback (на случай если RPC вернул профиль без name).
          const accountInfo = accountsInfo.find((a) => a.address === acc.address)
          return buildDisplayInfo(accountInfo!, profile, false)
        }
        return { ...acc, loading: false }
      })
    }
    return accounts.map((acc) => ({ ...acc, loading: false }))
  } catch (error) {
    console.error('Failed to fetch accounts profiles:', error)
    return accounts.map((acc) => ({ ...acc, loading: false }))
  }
}
