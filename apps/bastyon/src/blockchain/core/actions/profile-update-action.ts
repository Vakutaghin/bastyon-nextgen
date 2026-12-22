// Обновление профиля пользователя (имя, about, сайт, язык, аватар) через
// on-chain транзакцию `userInfo` — тот же механизм, что и при регистрации,
// но с уже существующего аккаунта (legacy: usersettings actions.save()).
//
// Сериализация/payload — через готовые serializeUserInfo/exportUserInfo
// (формат 1:1 с legacy kit.js). Ключи мессенджера (`k`) детерминированы из
// приватного ключа и ВСЕГДА ре-деривятся, чтобы апдейт их не потерял.
// Адреса для пожертвований (`b`) приходят из формы профиля.

import { UserError } from '@/helpers/common/user-error'
import { useAuthStore } from '@/blockchain'
import {
  serializeUserInfo,
  exportUserInfo,
  profileBytesRemaining,
  type UserInfoData,
} from '@nextgen/pocketnet/registration/user-info'
import { buildTransaction } from '../transactions/transaction-builder'
import { sendTransactionWithMessage } from '../transactions/transaction-sender'
import {
  getUnspents,
  filterAvailableUnspents,
  selectAndLockUnspents,
} from '../transactions/unspents-manager'
import { deriveMessengerKeys } from '../keys/key-generator'
import { DEFAULT_TX_FEE } from '@nextgen/pocketnet/wallet/amounts'
import { t } from '@/i18n'
import type { DonationAddress } from '@/helpers/profile/donation-addresses'

/** Поля, которые редактируются в edit-profile флоу. */
export interface ProfileUpdateInput {
  name: string
  about?: string
  site?: string
  language?: string
  /** Аватар: уже загруженный URL (data-URI нужно предварительно загрузить). */
  image?: string
  /** Адреса для пожертвований (поле `b`): без них транзакция их сотрёт. */
  addresses?: DonationAddress[]
}

/**
 * Собирает и отправляет userInfo-транзакцию с обновлёнными данными профиля.
 * Возвращает txid.
 */
export async function updateUserProfileInfo(input: ProfileUpdateInput): Promise<string> {
  const authStore = useAuthStore()
  const keyPair = authStore.getKeyPair
  const address = authStore.getUserAddress

  if (!keyPair || !address) throw new UserError(t('editProfile.errAuthRequired'))

  const name = (input.name || '').trim()
  if (!name) throw new UserError(t('editProfile.errNameRequired'))

  // Ключи мессенджера детерминированы из приватного ключа — ре-деривим (как legacy
  // на save), иначе апдейт профиля стёр бы их и сломал расшифровку сообщений.
  const publicKeys = deriveMessengerKeys(keyPair.privateKey).map((k) => k.public)

  const userInfoData: UserInfoData = {
    name,
    about: input.about || '',
    site: input.site || '',
    language: input.language || '',
    image: input.image || '',
    addresses: input.addresses || [],
    ref: '',
    keys: publicKeys,
  }

  const serializedData = serializeUserInfo(userInfoData)
  const remaining = profileBytesRemaining(serializedData)
  if (remaining < 0) throw new UserError(t('editProfile.bytesOver', { bytes: -remaining }))
  const messageData = exportUserInfo(userInfoData, false)

  let unspents = await getUnspents(address, 0, 9999999)
  unspents = filterAvailableUnspents(unspents, false)
  if (!unspents?.length) throw new UserError(t('editProfile.errNoUnspents'))

  const selectedUnspents = selectAndLockUnspents(unspents, DEFAULT_TX_FEE) // лок входов (S6)
  if (selectedUnspents.length === 0) throw new UserError(t('editProfile.errNoUnspents'))

  const builtTx = await buildTransaction({
    unspents: selectedUnspents,
    fromAddress: address,
    keyPair,
    serializedData,
    operationType: 'userInfo',
    fee: DEFAULT_TX_FEE,
  })

  return sendTransactionWithMessage({
    hex: builtTx.hex,
    messageData,
    operationType: 'userInfo',
    pending: { title: input.name },
  })
}
