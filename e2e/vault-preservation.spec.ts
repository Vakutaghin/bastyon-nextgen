import { expect, test, type Page } from '@playwright/test'
import { useMockNode } from './support/mock-node'

// Пустая страница того же origin. Между перезагрузками приложение не должно
// успеть начать миграцию вместо нас. Модули, WebCrypto и IndexedDB настоящие.
const path = '/test-vault-preservation'
const vault = '/src/blockchain/storage/index.ts'
const phrase = 'abandon '.repeat(11) + 'about'
const account = { address: 'test-wallet', name: 'reader', lastUsed: 1 }
const list = { accounts: [account], currentAccount: account.address }

test.beforeEach(async ({ page }) => {
  test.setTimeout(60000)
  await useMockNode(page, { profiles: [], posts: [], comments: [] })
  await page
    .context()
    .route('**' + path, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })
    )
  await page.goto(path)
})

async function checkWallet(page: Page) {
  const result = await page.evaluate(async () => {
    const { loadEncryptedData, loadAccountsList } = await import('/src/blockchain/storage/index.ts')
    return {
      mnemonic: loadEncryptedData({ persistent: true }).data,
      session: loadEncryptedData().data,
      account: loadEncryptedData({ persistent: true, storageKey: 'BST_ACCOUNT_test-wallet' }).data,
      list: loadAccountsList().data,
    }
  })
  expect(result).toEqual({ mnemonic: phrase, session: phrase, account: phrase, list })
}

test('перенос прежних записей, перезапуск в середине миграции, смена пароля и восстановление', async ({
  page,
}) => {
  await page.evaluate(
    async ({ phrase, list }) => {
      const { encryptData } = await import('/src/blockchain/storage/encryption.ts')
      const fp = 'test-device-fingerprint'
      const wrap = () =>
        JSON.stringify({ data: encryptData(phrase, fp), timestamp: 1, version: '2.0' })
      localStorage.setItem('BST_DEVICE_FINGERPRINT', fp)
      localStorage.setItem('BST_MNEMONIC', wrap())
      sessionStorage.setItem('BST_MNEMONIC', wrap())
      localStorage.setItem('BST_ACCOUNT_test-wallet', wrap())
      localStorage.setItem('BST_ACCOUNTS_LIST', encryptData(JSON.stringify(list), fp))
    },
    { phrase, list }
  )
  await page.reload()
  expect(
    await page.evaluate(async (url) => {
      const v = await import(url)
      await v.ensureVaultReady()
      const value = v.loadEncryptedData({ persistent: true })
      return (
        value.data === 'abandon '.repeat(11) + 'about' &&
        !!localStorage.getItem('BST_DEVICE_FINGERPRINT')
      )
    }, vault)
  ).toBe(true)
  await page.reload()
  expect(
    await page.evaluate(async (url) => {
      const v = await import(url)
      await v.ensureVaultReady()
      v.finalizeMigration()
      return localStorage.getItem('BST_DEVICE_FINGERPRINT')
    }, vault)
  ).toBeNull()
  await checkWallet(page)
  await page.evaluate(async (url) => {
    const v = await import(url)
    await v.enablePassphrase('old test password')
    await v.enablePassphrase('new test password')
    const env = JSON.parse(localStorage.getItem('BST_VAULT')!)
    env.ct = 'broken'
    localStorage.setItem('BST_VAULT', JSON.stringify(env))
  }, vault)
  await page.reload()
  expect(
    await page.evaluate(async (url) => {
      const v = await import(url)
      const boot = await v.ensureVaultReady()
      const old = await v.submitUnlockPassphrase('old test password')
      const valid = await v.submitUnlockPassphrase('new test password')
      return {
        status: boot.status,
        old: old.ok,
        valid: valid.ok,
        repaired: localStorage.getItem('BST_VAULT') === localStorage.getItem('BST_VAULT_BACKUP'),
      }
    }, vault)
  ).toEqual({ status: 'needs-passphrase', old: false, valid: true, repaired: true })
  await checkWallet(page)
  await page.evaluate(
    async (url) => (await import(url)).disablePassphrase('new test password'),
    vault
  )
  await page.reload()
  expect(await page.evaluate(async (url) => (await import(url)).ensureVaultReady(), vault)).toEqual(
    { status: 'unlocked', level: 'device' }
  )
  await checkWallet(page)
})

test('временный отказ ключа и повреждение обеих копий не затирают данные при повторном входе', async ({
  page,
}) => {
  await page.evaluate(
    async ({ vault, phrase }) => {
      const v = await import(vault)
      await v.ensureInitialized()
      if (!v.saveEncryptedData(phrase, { persistent: true }).success) throw new Error('save failed')
    },
    { vault, phrase }
  )
  await page.reload()
  expect(
    await page.evaluate(async (url) => {
      const v = await import(url)
      const { indexedDbVaultKeyStore } =
        await import('/src/blockchain/storage/vault/vault-key-store.ts')
      const snapshot = () =>
        JSON.stringify([
          localStorage.getItem('BST_MNEMONIC'),
          localStorage.getItem('BST_VAULT'),
          localStorage.getItem('BST_VAULT_BACKUP'),
        ])
      const original = snapshot()
      v.configureVault({ keyStore: { ...indexedDbVaultKeyStore, getKey: async () => null } })
      const missing = await v.ensureInitialized()
      const unchanged = original === snapshot()
      v.configureVault({ keyStore: indexedDbVaultKeyStore })
      const restored = await v.ensureVaultReady()
      v.lockVault()
      const backup = localStorage.getItem('BST_VAULT_BACKUP')!
      localStorage.setItem('BST_VAULT', '{')
      localStorage.setItem('BST_VAULT_BACKUP', 'broken')
      const damaged = snapshot()
      const invalid = await v.ensureInitialized()
      const preserved = damaged === snapshot()
      localStorage.setItem('BST_VAULT_BACKUP', backup)
      const recovered = await v.ensureVaultReady()
      return {
        missing: missing.issue,
        unchanged,
        restored: restored.status,
        invalid: invalid.issue,
        preserved,
        recovered: recovered.status,
        same: original === snapshot(),
        data: v.loadEncryptedData({ persistent: true }).data,
      }
    }, vault)
  ).toEqual({
    missing: 'V-KEY',
    unchanged: true,
    restored: 'unlocked',
    invalid: 'V-ENVELOPE',
    preserved: true,
    recovered: 'unlocked',
    same: true,
    data: phrase,
  })
})

test('старая вкладка не меняет пароль поверх изменения в соседней вкладке', async ({
  page,
  context,
}) => {
  await page.evaluate(async (url) => (await import(url)).ensureInitialized(), vault)
  const other = await context.newPage()
  await other.goto(path)
  await other.evaluate(async (url) => {
    const v = await import(url)
    await v.ensureVaultReady()
    await v.enablePassphrase('second tab password')
  }, vault)
  expect(
    await page.evaluate(async (url) => {
      const v = await import(url)
      try {
        await v.enablePassphrase('stale tab password')
        return false
      } catch (error) {
        return error instanceof Error && error.name === 'VaultLockedError'
      }
    }, vault)
  ).toBe(true)
  await page.reload()
  expect(
    await page.evaluate(
      async (url) => (await import(url)).submitUnlockPassphrase('second tab password'),
      vault
    )
  ).toMatchObject({ ok: true })
})
