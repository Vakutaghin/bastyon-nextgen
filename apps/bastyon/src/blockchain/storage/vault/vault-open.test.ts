import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  __resetVaultForTests,
  configureVault,
  disablePassphrase,
  enablePassphrase,
  ensureInitialized,
  ensureVaultReady,
  getVaultSecret,
  lockVault,
  submitPassphrase,
  VaultLockedError,
} from './crypto-vault'
import { createMemoryVaultKeyStore } from './vault-key-store'
import { memStorage } from './test-mem-storage'
import {
  DEVICE_FINGERPRINT_KEY,
  VAULT_ENVELOPE_KEY as PRIMARY,
  VAULT_ENVELOPE_BACKUP_KEY as BACKUP,
  MNEMONIC_STORAGE_KEY,
} from '../../constants/storage'

let store: ReturnType<typeof createMemoryVaultKeyStore>
let secret: string
beforeEach(async () => {
  vi.stubGlobal('localStorage', memStorage())
  vi.stubGlobal('sessionStorage', memStorage())
  vi.stubGlobal('navigator', {})
  __resetVaultForTests()
  store = createMemoryVaultKeyStore()
  configureVault({ keyStore: store })
  await ensureInitialized()
  secret = getVaultSecret()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function corruptPrimary() {
  const env = JSON.parse(localStorage.getItem(PRIMARY)!)
  env.ct = (env.ct.startsWith('A') ? 'B' : 'A') + env.ct.slice(1)
  localStorage.setItem(PRIMARY, JSON.stringify(env))
}

describe('открытие уже существующего сейфа', () => {
  it.each(['decrypt', 'missing', 'unavailable'])(
    'повторяет чтение при разовом сбое %s',
    async (cause) => {
      lockVault()
      const read = vi.spyOn(store, 'getKey')
      if (cause === 'decrypt') vi.spyOn(crypto.subtle, 'decrypt').mockRejectedValueOnce(new Error())
      if (cause === 'missing') read.mockResolvedValueOnce(null)
      if (cause === 'unavailable') read.mockRejectedValueOnce(new Error())
      const first = ensureVaultReady()
      expect(ensureVaultReady()).toBe(first)
      expect((await first).status).toBe('unlocked')
      expect(read).toHaveBeenCalledTimes(2)
      expect(getVaultSecret()).toBe(secret)
    }
  )

  it('поврежденный шифротекст заменяется только проверенной копией', async () => {
    lockVault()
    const original = localStorage.getItem(BACKUP)
    corruptPrimary()
    expect((await ensureVaultReady()).status).toBe('unlocked')
    expect(localStorage.getItem(PRIMARY)).toBe(original)
    expect(localStorage.getItem(BACKUP)).toBe(original)
    expect(getVaultSecret()).toBe(secret)
  })

  it('не записывает резервную копию поверх конкурентной смены сейфа', async () => {
    lockVault()
    corruptPrimary()
    const key = await store.getKey()
    vi.spyOn(store, 'getKey').mockImplementationOnce(async () => {
      localStorage.setItem(PRIMARY, 'changed')
      return key
    })
    expect((await ensureVaultReady()).status).toBe('storage-unavailable')
    expect(localStorage.getItem(PRIMARY)).toBe('changed')
    expect(() => getVaultSecret()).toThrow(VaultLockedError)
  })

  it('после двух ошибок расшифровки нет кеша ошибки и перезаписи при входе', async () => {
    lockVault()
    const original = localStorage.getItem(PRIMARY)
    const key = await store.getKey()
    localStorage.setItem(MNEMONIC_STORAGE_KEY, 'test-data')
    const decrypt = vi
      .spyOn(crypto.subtle, 'decrypt')
      .mockRejectedValue(new Error('private details'))
    expect(await ensureVaultReady()).toEqual({
      status: 'needs-reset',
      level: 'device',
      issue: 'V-DECRYPT',
    })
    expect((await ensureInitialized()).status).toBe('needs-reset')
    expect(await store.getKey()).toBe(key)
    expect(localStorage.getItem(PRIMARY)).toBe(original)
    expect(localStorage.getItem(BACKUP)).toBe(original)
    expect(localStorage.getItem(MNEMONIC_STORAGE_KEY)).toBe('test-data')
    expect(() => getVaultSecret()).toThrow(VaultLockedError)
    decrypt.mockRestore()
    expect((await ensureVaultReady()).status).toBe('unlocked')
    expect(getVaultSecret()).toBe(secret)
  })

  it('не пересоздает сейф без ключа', async () => {
    lockVault()
    await store.deleteKey()
    const original = localStorage.getItem(PRIMARY)
    expect((await ensureInitialized()).issue).toBe('V-KEY')
    expect(localStorage.getItem(PRIMARY)).toBe(original)
    expect(await store.getKey()).toBeNull()
  })

  it('не использует fingerprint при временной недоступности WebCrypto', async () => {
    lockVault()
    vi.stubGlobal('crypto', {})
    expect((await ensureInitialized()).issue).toBe('V-CRYPTO')
    expect(() => getVaultSecret()).toThrow(VaultLockedError)
  })

  it('не считает повреждение обеих копий пустым хранилищем', async () => {
    lockVault()
    localStorage.setItem(PRIMARY, '{')
    localStorage.setItem(BACKUP, 'broken')
    expect((await ensureInitialized()).issue).toBe('V-ENVELOPE')
    expect(localStorage.getItem(PRIMARY)).toBe('{')
    expect(localStorage.getItem(BACKUP)).toBe('broken')
  })

  it('требует действующий пароль для резервной копии', async () => {
    await enablePassphrase('current')
    lockVault()
    corruptPrimary()
    const damaged = localStorage.getItem(PRIMARY)
    expect((await ensureVaultReady()).status).toBe('needs-passphrase')
    expect((await submitPassphrase('wrong')).ok).toBe(false)
    expect(localStorage.getItem(PRIMARY)).toBe(damaged)
    expect((await submitPassphrase('current')).ok).toBe(true)
    expect(getVaultSecret()).toBe(secret)
    expect(localStorage.getItem(PRIMARY)).toBe(localStorage.getItem(BACKUP))
  })

  it('поврежденная запись с паролем не открывается с прежним ключом устройства', async () => {
    lockVault()
    localStorage.setItem(PRIMARY, JSON.stringify({ v: 1, mode: 'passphrase' }))
    expect((await ensureVaultReady()).issue).toBe('V-ENVELOPE')
    expect(() => getVaultSecret()).toThrow(VaultLockedError)
  })

  it('не заменяет утраченный конверт, если отпечаток не открывает данные', async () => {
    lockVault()
    const key = await store.getKey()
    localStorage.removeItem(PRIMARY)
    localStorage.removeItem(BACKUP)
    localStorage.setItem(DEVICE_FINGERPRINT_KEY, 'legacy-fingerprint')
    localStorage.setItem(MNEMONIC_STORAGE_KEY, 'broken')
    expect((await ensureInitialized()).issue).toBe('V-ENVELOPE')
    expect(await store.getKey()).toBe(key)
    expect(localStorage.getItem(PRIMARY)).toBeNull()
  })

  it('старый пароль из запасной копии не подходит', async () => {
    await enablePassphrase('old')
    const old = localStorage.getItem(PRIMARY)!
    await enablePassphrase('current')
    lockVault()
    localStorage.setItem(BACKUP, old)
    expect((await submitPassphrase('old')).ok).toBe(false)
    expect((await submitPassphrase('current')).ok).toBe(true)
  })
})

describe('сохранность при смене пароля', () => {
  it('при отказе записи основной копии обе записи остаются под действующим паролем', async () => {
    await enablePassphrase('current')
    const original = localStorage.getItem(PRIMARY)
    const write = localStorage.setItem.bind(localStorage)
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k, value) => {
      if (k === PRIMARY) throw new Error('quota')
      write(k, value)
    })
    await expect(enablePassphrase('replacement')).rejects.toThrow('quota')
    spy.mockRestore()
    expect(localStorage.getItem(PRIMARY)).toBe(original)
    expect(localStorage.getItem(BACKUP)).toBe(original)
    lockVault()
    corruptPrimary()
    expect((await submitPassphrase('current')).ok).toBe(true)
    expect(getVaultSecret()).toBe(secret)
  })

  it('блокировка во время смены пароля отменяет запись и сохраняет ключ устройства', async () => {
    const original = localStorage.getItem(PRIMARY)
    const key = await store.getKey()
    const pending = enablePassphrase('replacement')
    lockVault()
    await expect(pending).rejects.toThrow()
    expect(localStorage.getItem(PRIMARY)).toBe(original)
    expect(localStorage.getItem(BACKUP)).toBe(original)
    expect(await store.getKey()).toBe(key)
    expect((await ensureVaultReady()).status).toBe('unlocked')
    expect(getVaultSecret()).toBe(secret)
  })

  it('блокировка перед записью ключа устройства сохраняет обе копии под паролем', async () => {
    await enablePassphrase('current')
    const original = localStorage.getItem(PRIMARY)
    const createKey = store.createKey.bind(store)
    vi.spyOn(store, 'createKey').mockImplementationOnce(async () => {
      const key = await createKey()
      lockVault()
      return key
    })
    await expect(disablePassphrase('current')).rejects.toThrow(VaultLockedError)
    expect(localStorage.getItem(PRIMARY)).toBe(original)
    expect(localStorage.getItem(BACKUP)).toBe(original)
    expect((await ensureVaultReady()).status).toBe('needs-passphrase')
    expect((await submitPassphrase('current')).ok).toBe(true)
    expect(getVaultSecret()).toBe(secret)
  })

  it('смена режима обновляет результат повторного ensureVaultReady', async () => {
    expect((await ensureVaultReady()).level).toBe('device')
    await enablePassphrase('new')
    expect((await ensureVaultReady()).level).toBe('passphrase')
    await disablePassphrase('new')
    expect((await ensureVaultReady()).level).toBe('device')
  })
})
