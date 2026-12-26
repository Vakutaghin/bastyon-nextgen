import { expect, test, type Page } from '@playwright/test'
import { signWithdrawalAck, type MeshRevocation } from '../src/mesh/binding'
import { contact, MeshMatrix, openRoom, room } from './support/mesh-matrix'
import { meshPeer } from './support/mesh-peer'
import { goTo, installTauriMock, RnsBridge } from './support/mock-mesh'

test.use({ locale: 'ru-RU', actionTimeout: 12000 })

async function profile(page: Page, orbit: boolean) {
  const peer = await meshPeer('lxmf')
  const matrix = new MeshMatrix(peer.binding, false, orbit ? 'SECOND' : 'FIRST')
  const rns = new RnsBridge(page)
  const commands: string[] = []
  const receipts: string[] = []
  const install = async () => {
    // Fetch the peer profile through the mock RPC before enabling the
    // desktop bridge. It implements Reticulum commands only, not HTTP.
    await page.evaluate(async (address) => {
      const path = '/src/features/messenger/store/messenger-profile-cache.ts'
      const profiles = (await import(path)).useMessengerProfileCache()
      await profiles.fetchProfiles([address])
      if (!profiles.userProfiles[address]?.k) throw new Error('missing test profile')
    }, contact.address)
    await installTauriMock(page, {
      async invoke(cmd, args) {
        commands.push(cmd)
        if (cmd === 'rns_stored') {
          receipts.push(String(args.receipt))
          return { value: null }
        }
        return rns.invoke(cmd, args)
      },
    })
  }
  await matrix.firstStart(page, orbit ? undefined : install)
  if (orbit) {
    await page.evaluate(() => localStorage.setItem('bastyon_design', 'orbit'))
    await matrix.attach(page)
    await page.reload()
    await page.waitForSelector('#app > *', { state: 'attached' })
    await install()
    await openRoom(page)
  }
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const path = '/src/features/messenger/store/messenger-store.ts'
          return (await import(path)).useMessengerStore().syncState
        }),
      { timeout: 20000 }
    )
    .toBe('SYNCING')
  const node = async () => {
    await page.evaluate(async () => {
      const path = '/src/features/messenger/store/messenger-store.ts'
      const store = (await import(path)).useMessengerStore()
      store.closeFullScreen()
      store.closeWidget()
    })
    await goTo(page, '/mesh?net=reticulum')
    await page.getByRole('button', { name: 'Запустить', exact: true }).click()
    await expect(page.getByText(RnsBridge.ADDRESS, { exact: true })).toBeVisible()
  }
  const stop = async () => {
    const auto = page.getByRole('checkbox', { name: 'Запускать узел при входе в аккаунт' })
    await page.setViewportSize({ width: 360, height: 800 })
    await auto.check()
    const action = page.getByRole('button', { name: 'Остановить и отключить автозапуск' })
    await expect(action).toBeVisible()
    await expect
      .poll(() => action.evaluate((el) => el.getBoundingClientRect().right))
      .toBeLessThanOrEqual(360)
    await action.click()
    await expect(auto).not.toBeChecked()
    await expect(page.getByRole('button', { name: 'Запустить', exact: true })).toBeEnabled()
    expect(commands).toContain('rns_stop')
    expect(
      await page.evaluate(() =>
        Object.keys(localStorage)
          .filter((k) => k.startsWith('BST_RNS_'))
          .map((k) => JSON.parse(localStorage[k]).autostart)
      )
    ).toEqual([false])
  }
  const history = () =>
    page.evaluate(async () => {
      const path = '/src/db/database.ts'
      const { db } = await import(path)
      return (await db.meshMessages.toArray()).map((msg: { text: string }) => msg.text)
    })
  const state = () =>
    page.evaluate(async (dest) => {
      const path = '/src/mesh/store/mesh-routes-store.ts'
      const routes = (await import(path)).useMeshRoutesStore()
      const change = routes.recipients()[0]
      return {
        kind: change?.kind,
        proof: change?.proof as MeshRevocation,
        returned: !!(await routes.customFor(dest)),
      }
    }, peer.binding.dest)
  return { matrix, commands, receipts, node, stop, history, state, rns, peer }
}

test('one account in Classic and Orbit hands off LXMF and restores encrypted withdrawals', async ({
  browser,
  page,
}) => {
  test.setTimeout(150000)
  const other = await browser.newPage({ locale: 'ru-RU' })
  try {
    const [a, b] = await Promise.all([profile(page, false), profile(other, true)])
    await a.node()
    expect(b.commands).not.toContain('rns_start')
    await openRoom(page)
    await expect
      .poll(() =>
        page.evaluate(async (id) => {
          const path = '/src/features/messenger/store/messenger-store.ts'
          return (await import(path)).useMessengerStore().activeChatId === id
        }, room)
      )
      .toBe(true)
    expect(
      await page.evaluate(async (id) => {
        const path = '/src/features/messenger/store/messenger-store.ts'
        return (await import(path)).useMessengerStore().shareMeshBinding(id)
      }, room)
    ).toBe('sent')
    const panel = page.getByTestId('mesh-addresses')
    await panel.locator('summary').click()
    await panel.getByText('Отозвать через Matrix').click()
    await panel.getByText('Подтвердить', { exact: true }).click()
    await expect(panel).toContainText('Отзыв отправлен')
    const proof = (await a.state()).proof
    expect(a.matrix.sent).toHaveLength(2)
    const [share, withdraw] = a.matrix.sent
    const ack = { body: 'applied', bastyonMeshAck: signWithdrawalAck(contact, proof) }
    await a.matrix.deliver(ack)
    await expect.poll(a.state).toMatchObject({ kind: 'confirmed', returned: false })
    expect([share, withdraw].every((entry) => JSON.parse(entry!).msgtype === 'm.encrypted')).toBe(
      true
    )
    await b.matrix.replayOwn(withdraw!)
    await expect.poll(b.state).toMatchObject({ kind: 'sent', returned: false })
    await b.matrix.deliver(ack)
    await expect.poll(b.state).toMatchObject({ kind: 'confirmed', returned: false })
    await b.matrix.replayOwn(share!)
    await expect(other.getByText(/Reticulum lxmf@/).first()).toBeVisible()
    await expect.poll(b.state).toMatchObject({ kind: 'confirmed', returned: false })
    expect(b.matrix.sent).toHaveLength(0)
    await page.evaluate(async () => {
      const path = '/src/features/messenger/store/messenger-store.ts'
      ;(await import(path)).useMessengerStore().closeWidget()
    })
    await a.stop()
    await b.node()
    const packet = {
      kind: 'message',
      method: 'propagated',
      id: 'ab'.repeat(32),
      receipt: 'cd'.repeat(32),
      from: a.peer.binding.dest,
      content: 'delayed test',
      signed: true,
      title: '',
      timestamp: Date.now() / 1000,
    }
    a.rns.emit(packet)
    b.rns.emit(packet)
    b.rns.emit(packet)
    await expect.poll(() => b.receipts).toEqual([packet.receipt, packet.receipt])
    expect(await b.history()).toEqual([packet.content])
    expect(a.receipts).toEqual([])
    expect(await a.history()).toEqual([])
    await b.stop()
  } finally {
    await other.close()
  }
})
