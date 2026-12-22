import { expect, type Page, type Route } from '@playwright/test'
import { prepareDesign, signInTestUser, type Design } from './designs'
import type { MockNodeData } from './mock-node'
import { CORS, ME } from './mock-album'
import { p2pkhScript } from './p2pkh'

const post = 'a'.repeat(64)
// Участники из теста donate-action, отправитель из стандартного BIP39-вектора.
const author = 'PUUAaAByj6BEey5CSYxJoGXr1KishVyC3A'
const sender = ME.address
const reader = { address: sender, name: 'Читатель', reputation: 200 }
const external = '0x' + '2'.repeat(40)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const review = (page: Page) => page.getByRole('dialog', { name: 'Подтверждение платежа' })
const answer = (route: Route, data: unknown) =>
  route.fulfill({ headers: CORS, json: { result: 'success', data } })

export async function setup(
  page: Page,
  width = 390,
  overrides: Partial<MockNodeData> = {},
  design: Design = 'Orbit'
) {
  const state = {
    amount: 20 as number | null,
    sent: [] as unknown[][],
    fail: false,
    id: 'c'.repeat(64),
  }
  await page.setViewportSize({ width, height: 840 })
  const { visit, fits } = await prepareDesign(page, design, {
    profiles: [
      { address: author, name: 'Пейзаж', donations: [{ currency: 'eth', address: external }] },
      reader,
    ],
    posts: [{ txid: post, address: author, caption: 'Белые облака', message: 'В парке' }],
    comments: [],
    boosts: [{ txid: 'd'.repeat(64), boost: 3000000000 }],
    ...overrides,
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          sessionStorage.setItem('copied', value)
        },
      },
    })
  })
  await page.route(/\/signatures\/api-signature\.ts(\?.*)?$/, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: "export const generateApiSignature=()=>({signature:'test'});export const validateApiSignature=()=>({valid:true})",
    })
  )
  await page.route('**/txunspent', (route) =>
    answer(
      route,
      state.amount === null
        ? null
        : [
            {
              amount: state.amount,
              address: sender,
              txid: state.id,
              vout: 0,
              confirmations: 120,
              scriptPubKey: p2pkhScript(sender),
            },
          ]
    )
  )
  await page.route('**/sendrawtransactionwithmessage', (route) => {
    if (route.request().method() === 'OPTIONS') return answer(route, null)
    state.sent.push(route.request().postDataJSON().parameters)
    return answer(route, state.fail ? { unexpected: true } : 'f'.repeat(64))
  })
  await visit('/')
  if (design === 'Orbit')
    await expect(page.locator('.post-card').first()).toBeVisible({ timeout: 30000 })
  else await expect(page.getByText('В парке').first()).toBeVisible({ timeout: 30000 })
  await signInTestUser(page, reader)
  return Object.assign(state, { fits })
}

export { author, sender, post, external, button, review, answer }
