// Сессия пользователя: адрес, флаг wasLogged, список адресов кошелька + общий клин-ап.
// Шифрование/мнемоника → storage-keys.ts; список аккаунтов → storage-accounts.ts.

import type { Address } from '../types/addresses'
import type { StorageSaveResult } from '../types/storage'

import {
  MNEMONIC_STORAGE_KEY,
  USER_ADDRESS_STORAGE_KEY,
  WALLET_LABELS_KEY,
  WAS_LOGGED_KEY,
  WALLET_ADDRESSES_PREFIX,
  ADDITIONAL_WALLETS_LIST_KEY,
  LEGACY_WALLETS_LIST_KEY,
  ACCOUNT_STORAGE_PREFIX,
  DEVICE_FINGERPRINT_KEY,
  VAULT_ENVELOPE_KEY,
  VAULT_ENVELOPE_BACKUP_KEY,
  VAULT_MIGRATION_KEY,
  VAULT_ATTEMPTS_KEY,
  APP_LOCK_KEY,
  APP_LOCK_ATTEMPTS_KEY,
  MESSENGER_KEY_PINS_PREFIX,
  MESSENGER_DIALOGS_PREFIX,
  MESSENGER_CHANNELS_PREFIX,
  MESSENGER_SCREEN_PREFIX,
  MESH_VIEW_PREFIX,
  MESH_LAST_DEVICE_PREFIX,
  RNS_CONFIG_PREFIX,
  MESH_ROUTES_PREFIX,
  MESH_INBOX_PREFIX,
  IPNS_NAMES_PREFIX,
  IPNS_FOLLOW_PREFIX,
  BACKUP_VERIFIED_PREFIX,
  BACKUP_NUDGED_AT_KEY,
  PEERTUBE_TOKEN_PREFIX,
  PEERTUBE_RESUME_PREFIX,
  POST_DRAFT_KEY,
  RECENT_POST_TAGS_PREFIX,
  COMMENT_DRAFT_PREFIX,
  HELD_RATINGS_PREFIX,
  PENDING_REGISTRATION_KEY,
  PENDING_NICKNAME_KEY,
} from '../constants/storage'
import { ACCOUNTS_LIST_KEY } from './storage-constants'
import { clearStoredData } from './storage-keys'

/** Сохраняет адрес текущего пользователя в localStorage (не шифруется — публичный). */
export function saveUserAddress(address: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(USER_ADDRESS_STORAGE_KEY, address)
    }
  } catch {
    // Игнорируем ошибки
  }
}

/**
 * Синхронная проверка: есть ли в localStorage следы сохранённой сессии.
 * Не расшифровывает данные — только смотрит на наличие ключей.
 * Используется на старте, чтобы UI знал «нужно ли ждать restoreSession»
 * и показывал скелетон вместо мерцающей кнопки «Войти».
 */
export function hasStoredSession(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false
    if (localStorage.getItem(ACCOUNTS_LIST_KEY)) return true
    if (localStorage.getItem(WAS_LOGGED_KEY) === 'true') return true
    if (localStorage.getItem(MNEMONIC_STORAGE_KEY)) return true
  } catch {
    return false
  }
  return false
}

export function saveWasLogged(wasLogged: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(WAS_LOGGED_KEY, wasLogged ? 'true' : '')
    }
  } catch {
    // Игнорируем ошибки
  }
}

/**
 * Очищает все данные пользователя из обоих storage. Вызывается при signOut.
 *
 * P0-1/P1-12: помимо мнемоники и списка аккаунтов сносим ВСЕ per-account секреты
 * (BST_ACCOUNT_*), device-fingerprint и артефакты сейфа — раньше зашифрованные
 * приватники/мнемоники сиротели в localStorage после выхода. Асинхронное удаление
 * device-ключа сейфа из IndexedDB делает destroyVault() (его дожидается signOut).
 */
export function clearAllUserData(): void {
  try {
    // Шифрованная мнемоника
    clearStoredData({ persistent: true })
    clearStoredData({ persistent: false })

    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(USER_ADDRESS_STORAGE_KEY)
      localStorage.removeItem(WAS_LOGGED_KEY)
      localStorage.removeItem(ACCOUNTS_LIST_KEY)
      // Локальные данные кошельков (изоляция между аккаунтами на одном устройстве).
      localStorage.removeItem(ADDITIONAL_WALLETS_LIST_KEY)
      localStorage.removeItem(LEGACY_WALLETS_LIST_KEY)
      localStorage.removeItem(WALLET_LABELS_KEY)

      // Per-account секреты (BST_ACCOUNT_<addr>) — собираем ключи, затем удаляем.
      const accountKeys: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k && k.startsWith(ACCOUNT_STORAGE_PREFIX)) accountKeys.push(k)
      }
      for (const k of accountKeys) localStorage.removeItem(k)

      // Пины ключей собеседников мессенджера (TOFU), список диалогов с прошлого
      // запуска и отметки «бэкап проверен» — список контактов/адресов не должен
      // переживать выход и светиться другому аккаунту на устройстве.
      // Плюс токены PeerTube, resume-состояние загрузок и черновики комментариев
      // (V14) — тоже per-user и тоже не должны переживать выход.
      const purgePrefixes = [
        MESSENGER_KEY_PINS_PREFIX,
        MESSENGER_DIALOGS_PREFIX,
        MESSENGER_CHANNELS_PREFIX,
        MESSENGER_SCREEN_PREFIX,
        MESH_VIEW_PREFIX,
        MESH_LAST_DEVICE_PREFIX,
        RNS_CONFIG_PREFIX,
        MESH_ROUTES_PREFIX,
        MESH_INBOX_PREFIX,
        IPNS_NAMES_PREFIX,
        IPNS_FOLLOW_PREFIX,
        BACKUP_VERIFIED_PREFIX,
        PEERTUBE_TOKEN_PREFIX,
        PEERTUBE_RESUME_PREFIX,
        RECENT_POST_TAGS_PREFIX,
        COMMENT_DRAFT_PREFIX,
        HELD_RATINGS_PREFIX,
      ]
      const prefixed: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k && purgePrefixes.some((prefix) => k.startsWith(prefix))) prefixed.push(k)
      }
      for (const k of prefixed) localStorage.removeItem(k)
      localStorage.removeItem(BACKUP_NUDGED_AT_KEY)
      // Черновик поста: legacy-ключ и per-account `bastyon_post_draft:<addr>` (N8).
      localStorage.removeItem(POST_DRAFT_KEY)
      removeLocalKeysWithPrefix(`${POST_DRAFT_KEY}:`)
      // Брошенная регистрация не должна пережить выход и стереть следующий
      // аккаунт на буте (V8).
      localStorage.removeItem(PENDING_REGISTRATION_KEY)
      localStorage.removeItem(PENDING_NICKNAME_KEY)

      // Device-fingerprint + артефакты сейфа (конверт/backup/маркеры/троттлинг).
      localStorage.removeItem(DEVICE_FINGERPRINT_KEY)
      localStorage.removeItem(VAULT_ENVELOPE_KEY)
      localStorage.removeItem(VAULT_ENVELOPE_BACKUP_KEY)
      localStorage.removeItem(VAULT_MIGRATION_KEY)
      localStorage.removeItem(VAULT_ATTEMPTS_KEY)
      // Замок приложения проверяется секретом сейфа: без сейфа его не открыть.
      localStorage.removeItem(APP_LOCK_KEY)
      localStorage.removeItem(APP_LOCK_ATTEMPTS_KEY)
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(ACCOUNTS_LIST_KEY)
    }
  } catch {
    // Игнорируем ошибки
  }
}

function removeLocalKeysWithPrefix(prefix: string): void {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k && k.startsWith(prefix)) keys.push(k)
  }
  for (const k of keys) localStorage.removeItem(k)
}

/**
 * Локальные данные одного аккаунта при его удалении (Р5): per-account
 * черновики поста/комментариев и список диалогов мессенджера в localStorage.
 * IDB-часть (избранное, история поиска, фильтры уведомлений) — в
 * auth-store.removeAccount через API таблиц.
 */
export function clearAccountScopedLocalData(address: Address): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.removeItem(`${POST_DRAFT_KEY}:${address}`)
    removeLocalKeysWithPrefix(`${RECENT_POST_TAGS_PREFIX}${address}:`)
    removeLocalKeysWithPrefix(`${COMMENT_DRAFT_PREFIX}${address}:`)
    localStorage.removeItem(`${HELD_RATINGS_PREFIX}${address}`)
    localStorage.removeItem(`${MESSENGER_DIALOGS_PREFIX}${address}`)
    localStorage.removeItem(`${MESSENGER_CHANNELS_PREFIX}${address}`)
    localStorage.removeItem(`${MESSENGER_SCREEN_PREFIX}${address}`)
    removeLocalKeysWithPrefix(`${MESH_VIEW_PREFIX}${address}:`)
    localStorage.removeItem(`${MESH_LAST_DEVICE_PREFIX}${address}`)
    for (const section of ['', 'RRC_', 'NOMAD_', 'SITE_'])
      localStorage.removeItem(RNS_CONFIG_PREFIX + section + address)
    localStorage.removeItem(`${MESH_ROUTES_PREFIX}${address}`)
    removeLocalKeysWithPrefix(`${MESH_INBOX_PREFIX}${address}:`)
    localStorage.removeItem(`${IPNS_NAMES_PREFIX}${address}`)
    localStorage.removeItem(`${IPNS_FOLLOW_PREFIX}${address}`)
  } catch {
    /* ignore */
  }
}

// --- Wallet addresses (P2SH-производные для одного аккаунта) ---

function walletAddressesKey(address: Address): string {
  return WALLET_ADDRESSES_PREFIX + address
}

/**
 * Список адресов кошелька (производные P2SH) для аккаунта.
 * Как в старом приложении: sdk.addresses.storage.addresses (wallets2).
 */
export function getWalletAddressesList(address: Address): string[] {
  try {
    const key = walletAddressesKey(address)
    const raw = (typeof localStorage !== 'undefined' && localStorage.getItem(key)) || null
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((a: unknown) => typeof a === 'string') : []
  } catch {
    return []
  }
}

export function saveWalletAddressesList(address: Address, addresses: string[]): StorageSaveResult {
  try {
    const key = walletAddressesKey(address)
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(addresses))
    }
    return { success: true }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : String(e) }
  }
}

/** Читает объект дополнительных кошельков из LS: { [accountAddress]: string[] }. */
function getAddressListsMap(key: string): Record<string, string[]> {
  try {
    const raw = (typeof localStorage !== 'undefined' && localStorage.getItem(key)) || null
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return typeof parsed === 'object' && parsed !== null ? parsed : {}
  } catch {
    return {}
  }
}

function getAddressList(key: string, address: Address): string[] {
  const list = getAddressListsMap(key)[address]
  return Array.isArray(list) ? list.filter((a: unknown) => typeof a === 'string') : []
}

function saveAddressList(key: string, address: Address, addresses: string[]): StorageSaveResult {
  try {
    const map = getAddressListsMap(key)
    map[address] = addresses
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(map))
    }
    return { success: true }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : String(e) }
  }
}

/**
 * Список адресов дополнительных кошельков (индексы 0, 1, …) для аккаунта.
 * Хранится в общем ключе BST_ADDITIONAL_WALLETS_LIST.
 */
export function getAdditionalWalletAddressesList(address: Address): string[] {
  return getAddressList(ADDITIONAL_WALLETS_LIST_KEY, address)
}

export function saveAdditionalWalletAddressesList(
  address: Address,
  addresses: string[]
): StorageSaveResult {
  return saveAddressList(ADDITIONAL_WALLETS_LIST_KEY, address, addresses)
}

/** Прежние адреса кошелька аккаунта (LEGACY_WALLETS_LIST_KEY). */
export function getLegacyWalletAddressesList(address: Address): string[] {
  return getAddressList(LEGACY_WALLETS_LIST_KEY, address)
}

export function saveLegacyWalletAddressesList(
  address: Address,
  addresses: string[]
): StorageSaveResult {
  return saveAddressList(LEGACY_WALLETS_LIST_KEY, address, addresses)
}

// ─── Ярлыки кошельков (локальные, косметические) ──────────────────────────────

function getWalletLabelsMap(): Record<string, Record<string, string>> {
  try {
    const raw =
      (typeof localStorage !== 'undefined' && localStorage.getItem(WALLET_LABELS_KEY)) || null
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return typeof parsed === 'object' && parsed !== null ? parsed : {}
  } catch {
    return {}
  }
}

/** Ярлык конкретного кошелька аккаунта (пустая строка, если не задан). */
export function getWalletLabel(accountAddress: Address, walletAddress: string): string {
  const perAccount = getWalletLabelsMap()[accountAddress]
  const label = perAccount?.[walletAddress]
  return typeof label === 'string' ? label : ''
}

/** Устанавливает/снимает ярлык кошелька. Пустой `label` удаляет запись. */
export function setWalletLabel(
  accountAddress: Address,
  walletAddress: string,
  label: string
): StorageSaveResult {
  try {
    const map = getWalletLabelsMap()
    const perAccount = { ...(map[accountAddress] ?? {}) }
    const trimmed = label.trim().slice(0, 40)
    if (trimmed) perAccount[walletAddress] = trimmed
    else delete perAccount[walletAddress]
    map[accountAddress] = perAccount
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(WALLET_LABELS_KEY, JSON.stringify(map))
    }
    return { success: true }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : String(e) }
  }
}
