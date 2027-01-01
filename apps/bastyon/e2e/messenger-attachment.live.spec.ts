import { test, expect, type Page } from '@playwright/test'
import { newAccounts, openChatWith, send, signedIn } from './support/live-matrix'

const BASE = process.env.E2E_SYNAPSE_URL
test.skip(!BASE, 'Requires a local Synapse')
test.use({ baseURL: BASE })

interface TestMessenger {
  activeChatId: string
  activeMessages: { type: string; info?: { secrets?: unknown } }[]
  sendFile: (id: string, file: File) => Promise<void>
  attachmentBlob: (message: unknown) => Promise<Blob>
}

function attachment(page: Page, body?: string) {
  return page.evaluate(async (text) => {
    const app = (
      document.querySelector('#app') as unknown as {
        __vue_app__: {
          config: { globalProperties: { $pinia: { _s: Map<string, TestMessenger> } } }
        }
      }
    ).__vue_app__
    const store = app.config.globalProperties.$pinia._s.get('messenger')!
    if (text) {
      await store.sendFile(
        store.activeChatId,
        new File([text], 'fixture.txt', { type: 'text/plain' })
      )
      return null
    }
    const file = store.activeMessages.find((m) => m.type === 'file')
    if (!file) return null
    if (!file.info?.secrets) throw new Error('Missing wrapped key')
    return (await store.attachmentBlob(file)).text()
  }, body)
}
test('encrypted file opens on a second client', async ({ browser }) => {
  test.setTimeout(180000)
  const accounts = await newAccounts(browser, 2)
  const data = {
    profiles: accounts.map(({ address, keys }, i) => ({
      id: 1001 + i,
      address,
      name: 'test_' + i,
      k: keys,
    })),
    posts: [],
    comments: [],
  }
  const a = await signedIn(browser, accounts[0]!, data)
  const b = await signedIn(browser, accounts[1]!, data)
  await openChatWith(a, accounts[1]!, true)
  await send(a, 'fixture room')
  await expect(a.getByTitle(/^(Прочитано|Отправлено, ещё не прочитано)$/).last()).toBeVisible({
    timeout: 60000,
  })
  await openChatWith(b, accounts[0]!, false, { invited: true })
  await expect(b.getByText('fixture room')).toBeVisible({ timeout: 60000 })
  const text = 'private file sentinel 8243'
  const upload = a.waitForRequest(
    (req) => req.method() === 'POST' && req.url().includes('/media/v3/upload')
  )
  await attachment(a, text)
  const bytes = (await upload).postDataBuffer()
  expect(bytes?.length).toBeGreaterThan(0)
  expect(bytes?.includes(text)).toBe(false)
  await expect.poll(() => attachment(b), { timeout: 60000 }).toBe(text)
})
