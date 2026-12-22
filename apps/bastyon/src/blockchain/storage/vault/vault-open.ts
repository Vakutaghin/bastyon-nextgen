// Читаем обе копии до первого await. Восстанавливаем только проверенную AES-GCM
// запись и только если за время чтения другая вкладка не сменила сейф.
import { VAULT_ENVELOPE_BACKUP_KEY, VAULT_ENVELOPE_KEY } from '../../constants/storage'
import { ls } from './vault-ls'
import { parseEnvelope, type VaultEnvelope, type PassphraseEnvelope } from './vault-envelope-store'
import { b64ToBytes, derivePassphraseKey, SECRET_BYTES, unwrapSecret } from './vault-crypto'
import { VaultTimeoutError, type VaultKeyStore } from './vault-key-store'

export type VaultIssue = 'V-STORAGE' | 'V-CRYPTO' | 'V-KEY' | 'V-DECRYPT' | 'V-ENVELOPE'

export function readCopies() {
  const store = ls()
  if (!store) throw new Error('vault storage unavailable')
  const primaryRaw = store.getItem(VAULT_ENVELOPE_KEY)
  const backupRaw = store.getItem(VAULT_ENVELOPE_BACKUP_KEY)
  const primary = parseEnvelope(primaryRaw)
  let backup = parseEnvelope(backupRaw)
  // Даже частично читаемый основной конверт с паролем запрещает откат
  // к device-копии после прерванной смены режима.
  if (primaryRaw && !primary && backup?.mode === 'device') {
    try {
      if (JSON.parse(primaryRaw)?.mode === 'passphrase') backup = null
    } catch {
      // Полностью нечитаемую запись по-прежнему восстанавливаем по копии.
    }
  }
  return {
    primary,
    backup,
    present: primaryRaw !== null || backupRaw !== null,
    current() {
      return (
        store.getItem(VAULT_ENVELOPE_KEY) === primaryRaw &&
        store.getItem(VAULT_ENVELOPE_BACKUP_KEY) === backupRaw
      )
    },
    repair(env: VaultEnvelope) {
      if (!this.current()) throw new Error('vault changed')
      if (env === primary || !backupRaw) return
      try {
        store.setItem(VAULT_ENVELOPE_KEY, backupRaw)
      } catch {
        // Даже при нехватке места проверенная копия остаётся на месте.
      }
    },
  }
}

type Copies = ReturnType<typeof readCopies>

async function decrypt(key: CryptoKey, env: VaultEnvelope): Promise<Uint8Array> {
  const secret = await unwrapSecret(key, env)
  if (secret.length !== SECRET_BYTES) throw new Error('invalid vault secret')
  return secret
}

type DeviceResult =
  | { secret: Uint8Array; env: VaultEnvelope }
  | { issue: 'V-STORAGE' | 'V-KEY' | 'V-DECRYPT' }

export async function openDevice(copies: Copies, store: VaultKeyStore): Promise<DeviceResult> {
  const { primary, backup } = copies
  const candidates = []
  if (primary?.mode === 'device') candidates.push(primary)
  if (
    backup?.mode === 'device' &&
    primary?.mode !== 'passphrase' &&
    (primary?.ct !== backup.ct || primary.iv !== backup.iv)
  )
    candidates.push(backup)

  // Один повтор с новым чтением ключа. Пустой ответ хранилища тоже бывает временным.
  let issue: 'V-STORAGE' | 'V-KEY' | 'V-DECRYPT' = 'V-STORAGE'
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 200))
    let key: CryptoKey | null
    try {
      key = await store.getKey()
    } catch (e) {
      // Если IndexedDB уже исчерпала таймаут, повтор остается за пользователем.
      if (e instanceof VaultTimeoutError) return { issue: 'V-STORAGE' }
      issue = 'V-STORAGE'
      continue
    }
    if (!key) {
      issue = 'V-KEY'
      continue
    }
    for (const env of candidates) {
      let secret: Uint8Array
      try {
        secret = await decrypt(key, env)
      } catch {
        issue = 'V-DECRYPT'
        continue
      }
      if (!copies.current()) return { issue: 'V-STORAGE' }
      copies.repair(env)
      return { secret, env }
    }
  }
  return { issue: copies.current() ? issue : 'V-STORAGE' }
}

// Только один набор параметров KDF и один пароль на попытку. Старый пароль
// из другой версии сейфа или запасной device-ключ не могут обойти защиту.
export async function openPassphrase(copies: Copies, pw: string, env: PassphraseEnvelope) {
  const key = await derivePassphraseKey(pw, b64ToBytes(env.salt), env.iter, env.hash)
  const backup = copies.backup
  let secret: Uint8Array
  let verified = env
  try {
    secret = await decrypt(key, env)
  } catch (error) {
    if (
      backup?.mode !== 'passphrase' ||
      backup.salt !== env.salt ||
      backup.iter !== env.iter ||
      backup.hash !== env.hash ||
      (backup.ct === env.ct && backup.iv === env.iv)
    )
      throw error
    secret = await decrypt(key, backup)
    verified = backup
  }
  copies.repair(verified)
  return { secret, env: verified }
}
