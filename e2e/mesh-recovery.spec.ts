import { test, expect, type Page } from '@playwright/test'
import { MeshMatrix, openRoom, room } from './support/mesh-matrix'
import { attachPeer, meshPeer } from './support/mesh-peer'
import { installTauriMock } from './support/mock-mesh'

test.use({ locale: 'ru-RU' })

async function inbox(page: Page) {
  return page.evaluate(
    () => Object.keys(localStorage).filter((k) => k.startsWith('BST_MESH_INBOX_')).length
  )
}

// Opening a room during account bootstrap races the initial messenger reset.
async function waitOffline(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(async (id) => {
          const path = '/src/features/messenger/store/messenger-store.ts'
          const store = (await import(path)).useMessengerStore()
          return (
            store.syncState === 'ERROR' && store.dialogs.some((d: { id: string }) => d.id === id)
          )
        }, room),
      { timeout: 20000 }
    )
    .toBe(true)
}

async function interrupt(page: Page, chromium: boolean) {
  if (chromium) {
    const cdp = await page.context().newCDPSession(page)
    const crashed = page.waitForEvent('crash')
    void cdp.send('Page.crash').catch(() => {})
    await crashed
  }
  await page.close()
}

for (const design of ['classic', 'orbit']) {
  for (const network of ['meshtastic', 'meshcore'] as const) {
    test(
      design + ' restores ' + network + ' after a storage interruption',
      async ({ page, context, browserName }) => {
        test.setTimeout(120000)
        const peer = await meshPeer(network)
        const matrix = new MeshMatrix(peer.binding)
        const full = network === 'meshtastic'
        const content = 'Radio recovery check'
        try {
          await matrix.firstStart(page)
          matrix.online = false
          await context.addInitScript(
            (name) => localStorage.setItem('bastyon_design', name),
            design
          )
          await page.reload({ waitUntil: 'domcontentloaded' })
          await page.waitForSelector('#app > *', { state: 'attached' })
          await waitOffline(page)
          await openRoom(page)
          await expect(page.getByPlaceholder('Введите сообщение...')).toBeVisible({
            timeout: 15000,
          })
          const radio = await attachPeer(page, peer)
          await radio.connect()
          await page.evaluate(async (full) => {
            const storePath = '/src/features/messenger/store/messenger-store.ts'
            const dbPath = '/src/db/apis/mesh-api.ts'
            const store = (await import(storePath)).useMessengerStore()
            store.isFullScreen = full
            const { meshAPI } = await import(dbPath)
            meshAPI.addMessage = full ? () => new Promise(() => {}) : async () => null
          }, full)
          await peer.reply(content)
          await expect.poll(() => inbox(page), { timeout: 15000 }).toBe(1)
          if (!full) {
            await expect(page.getByText(/Есть временная копия сообщения/).first()).toBeVisible()
            await expect(
              page.getByText(content, { exact: true }).filter({ visible: true }).first()
            ).toBeVisible()
          }
          await interrupt(page, browserName === 'chromium')
          const cold = await context.newPage()
          await matrix.attach(cold)
          await cold.goto('/', { waitUntil: 'domcontentloaded' })
          await cold.waitForSelector('#app > *', { state: 'attached' })
          await expect.poll(() => inbox(cold), { timeout: 15000 }).toBe(0)
          await waitOffline(cold)
          await openRoom(cold)
          await cold.evaluate(async (full) => {
            const path = '/src/features/messenger/store/messenger-store.ts'
            const store = (await import(path)).useMessengerStore()
            store.isFullScreen = full
          }, full)
          await expect(
            cold.getByText(content, { exact: true }).filter({ visible: true }).first()
          ).toBeVisible({ timeout: 15000 })
          expect(
            await cold.evaluate(async () => {
              const path = '/src/db/database.ts'
              return (await import(path)).db.meshMessages.count()
            })
          ).toBe(1)
          // Both paths unavailable: leave a persistent warning in the active UI.
          await cold.evaluate(async () => {
            const dbPath = '/src/db/apis/mesh-api.ts'
            const chatPath = '/src/mesh/store/mesh-chat-store.ts'
            const chat = (await import(chatPath)).useMeshChatStore()
            const { meshAPI } = await import(dbPath)
            meshAPI.addMessage = async () => null
            const set = Storage.prototype.setItem
            Storage.prototype.setItem = function (k, v) {
              if (k.startsWith('BST_MESH_INBOX_'))
                throw new DOMException('full', 'QuotaExceededError')
              set.call(this, k, v)
            }
            await chat.receive(
              {
                kind: 'direct',
                peerKey: 'ab'.repeat(32),
                peerPrefix: 'ab'.repeat(6),
                senderName: 'Test',
                room: false,
                senderTimestamp: 42,
                text: 'Temporary test',
              },
              'cd'.repeat(32)
            )
          })
          await expect(cold.getByText(/При закрытии оно может потеряться/).first()).toBeVisible()
          expect(await inbox(cold)).toBe(0)
          expect(matrix.sent).toEqual([])
        } finally {
          await peer.close()
        }
      }
    )
  }
}

test('LXMF survives a renderer interruption while the receipt is pending', async ({
  page,
  context,
  browserName,
}) => {
  test.setTimeout(120000)
  const peer = await meshPeer('lxmf')
  const matrix = new MeshMatrix(peer.binding)
  const receipt = 'cd'.repeat(32)
  const attempts: unknown[] = []
  async function deliver(target: Page) {
    await installTauriMock(target, {
      async invoke(cmd, args) {
        if (cmd === 'rns_stored') {
          attempts.push(args.receipt)
          if (attempts.length === 1) return new Promise<never>(() => {})
        }
        return { value: null }
      },
    })
    return target.evaluate(async (receipt) => {
      const path = '/src/mesh/store/mesh-chat-store.ts'
      const dbPath = '/src/db/database.ts'
      const chat = (await import(path)).useMeshChatStore()
      const { db } = await import(dbPath)
      await chat.receiveLxmf(
        {
          kind: 'message',
          id: 'ab'.repeat(32),
          receipt,
          method: 'propagated',
          from: 'b0'.repeat(16),
          title: '',
          content: 'Local delivery',
          timestamp: 42,
          signed: true,
        },
        'aa'.repeat(16),
        'Radio test'
      )
      return { rows: await db.meshMessages.count(), unread: chat.dialogs[0]?.unread }
    }, receipt)
  }
  await matrix.firstStart(page)
  matrix.online = false
  expect(await deliver(page)).toEqual({ rows: 1, unread: 1 })
  await expect.poll(() => attempts.length).toBe(1)
  await interrupt(page, browserName === 'chromium')
  const cold = await context.newPage()
  await matrix.attach(cold)
  await cold.goto('/', { waitUntil: 'domcontentloaded' })
  await cold.waitForSelector('#app > *', { state: 'attached' })
  await waitOffline(cold)
  await expect
    .poll(() =>
      cold.evaluate(async () => {
        const path = '/src/db/database.ts'
        return (await import(path)).db.meshMessages.count()
      })
    )
    .toBe(1)
  expect(await deliver(cold)).toEqual({ rows: 1, unread: 1 })
  await expect.poll(() => attempts).toEqual([receipt, receipt])
})
