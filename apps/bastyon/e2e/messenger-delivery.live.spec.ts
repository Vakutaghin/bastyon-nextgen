import { test, expect, type Route } from '@playwright/test'
import { type MockNodeData } from './support/mock-node'
import {
  matrixReady,
  newAccounts,
  openChatWith,
  send,
  signedIn,
  type Account,
} from './support/live-matrix'

const BASE = process.env.E2E_SYNAPSE_URL
test.skip(!BASE, 'нужен локальный Synapse, см. шапку matrix-receipts.live.spec.ts')
test.use({ baseURL: BASE })

function profiles(alice: Account, bob: Account): MockNodeData {
  return {
    profiles: [
      { address: alice.address, name: 'alice_e2e', k: alice.keys },
      { address: bob.address, name: 'bob_e2e', k: bob.keys },
    ],
    posts: [],
    comments: [],
  }
}

test('lost response and reload', async ({ browser }) => {
  test.setTimeout(300000)
  const [alice, bob] = await newAccounts(browser, 2)
  const data = profiles(alice!, bob!)
  const a = await signedIn(browser, alice!, data)
  const b = await signedIn(browser, bob!, data)
  await openChatWith(a, bob!, true)
  await send(a, 'start-demo')
  await openChatWith(b, alice!, false, { invited: true })
  await expect(b.getByText('start-demo')).toBeVisible({ timeout: 60000 })
  const count = () =>
    b.evaluate(async () => {
      const { matrixService } = await import('/src/features/messenger/services/matrix-service.ts')
      return new Set(
        matrixService
          .getRooms()[0]
          .getLiveTimeline()
          .getEvents()
          .filter((e: { getType: () => string }) => e.getType() === 'm.room.message')
          .map((e: { getId: () => string }) => e.getId())
      ).size
    })
  await a.evaluate(async () => {
    const { matrixService } = await import('/src/features/messenger/services/matrix-service.ts')
    matrixService.getClient().syncApi.stop()
  })
  let puts = 0
  const intercept = async (route: Route) => {
    if (route.request().method() !== 'PUT') return route.fallback()
    const res = await route.fetch()
    if (res.status() === 200) puts++
    await route.fulfill({ status: 504, json: { errcode: 'M_UNKNOWN', error: 'test' } })
  }
  const pattern = '**/send/m.room.message/**'
  await a.route(pattern, intercept)
  await send(a, 'retry-demo')
  await expect.poll(() => puts, { timeout: 30000 }).toBeGreaterThan(0)
  await expect.poll(count, { timeout: 30000 }).toBe(2)
  const failed = () =>
    a.evaluate(() => {
      const s = (
        document.querySelector('#app') as unknown as {
          __vue_app__: {
            config: {
              globalProperties: {
                $pinia: { _s: Map<string, { activeMessages: { status: string }[] }> }
              }
            }
          }
        }
      ).__vue_app__.config.globalProperties.$pinia._s.get('messenger')!
      return s.activeMessages.filter((m) => m.status === 'failed').length
    })
  await expect.poll(failed, { timeout: 95000 }).toBe(1)
  await a.waitForTimeout(1100)
  await a.unroute(pattern, intercept)
  await openChatWith(a, bob!, false)
  await matrixReady(a)
  await expect(a.getByText('retry-demo', { exact: true })).toHaveCount(1, { timeout: 30000 })
  await expect.poll(failed, { timeout: 30000 }).toBe(0)
  await expect.poll(count).toBe(2)
  expect(puts).toBeGreaterThan(0)
})
