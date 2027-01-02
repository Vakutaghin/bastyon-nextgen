import { chooseOption } from './support/choose-option'
import { test, expect, type Page } from '@playwright/test'
import { signBinding, signWithdrawalAck, type MeshRevocation } from '../src/mesh/binding'
import { deriveRnsIdentity } from '../src/mesh/reticulum/identity'
import { contact, MeshMatrix, openRoom } from './support/mesh-matrix'
import { attachPeer, meshPeer } from './support/mesh-peer'
import { goTo } from './support/mock-mesh'

test.use({ locale: 'ru-RU' })
async function start(page: Page, design: string, withdrawn = false) {
  const peer = await meshPeer('lxmf')
  const matrix = new MeshMatrix(peer.binding, withdrawn)
  await matrix.firstStart(page)
  if (design === 'orbit') {
    await page.evaluate(() => localStorage.setItem('bastyon_design', 'orbit'))
    await matrix.attach(page)
    await page.reload()
    await page.waitForSelector('#app > *', { state: 'attached' })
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
  const radio = await attachPeer(page, peer)
  await radio.connect()
  if (design === 'orbit')
    await page.evaluate(async () => {
      const path = '/src/features/messenger/store/messenger-store.ts'
      ;(await import(path)).useMessengerStore().isFullScreen = true
    })
  const panel = page.getByTestId('mesh-addresses')
  await panel.locator('summary').click()
  return { peer, panel, matrix }
}
for (const design of ['classic', 'orbit']) {
  test(
    design + ' only sends one consented encrypted reply and verifies a withdrawal acknowledgement',
    async ({ page }) => {
      test.setTimeout(90000)
      const { panel, matrix, peer } = await start(page, design)
      const consent = panel.getByRole('checkbox')
      await expect(consent).not.toBeChecked()
      await consent.check()
      await expect(consent).toBeChecked()
      await panel.getByRole('button', { name: 'Заблокировать LXMF' }).click()
      await expect(consent).toHaveCount(0)
      await panel.getByRole('button', { name: 'Разблокировать LXMF' }).click()
      await expect(consent).not.toBeChecked()
      await consent.check()
      const keys = { ...contact, identity: await deriveRnsIdentity(contact.privateKey) }
      const update = (step: number) => signBinding(keys, peer.binding.ts + step)
      await matrix.deliver({ body: 'loop', bastyonMeshAuto: true, bastyonMesh: [update(1)] })
      await expect(page.getByText('loop', { exact: true }).first()).toBeVisible()
      expect(matrix.sent).toHaveLength(0)
      await matrix.deliver({ body: 'refresh', bastyonMesh: [update(2)] })
      await expect.poll(() => matrix.sent.length, { timeout: 10000 }).toBe(1)
      await expect(consent).not.toBeChecked()
      await matrix.deliver({ body: 'another', bastyonMesh: [update(3)] })
      await expect(page.getByText('another', { exact: true }).first()).toBeVisible()
      expect(matrix.sent).toHaveLength(1)
      await panel.getByText('Отозвать через Matrix').click()
      await panel.getByText('Подтвердить', { exact: true }).click()
      await expect(panel).toContainText('Отзыв отправлен')
      const proof = await page.evaluate(async () => {
        const path = '/src/mesh/store/mesh-routes-store.ts'
        return (await import(path)).useMeshRoutesStore().recipients()[0].proof as MeshRevocation
      })
      await matrix.deliver({ body: 'applied', bastyonMeshAck: signWithdrawalAck(contact, proof) })
      await expect(panel).toContainText('Собеседник подтвердил применение отзыва')
      await expect(consent).toHaveCount(0)
      expect(matrix.sent).toHaveLength(2)
      expect(
        matrix.sent.every(
          (m) => JSON.parse(m).msgtype === 'm.encrypted' && !m.includes('bastyonMesh')
        )
      ).toBe(true)
      await page.evaluate(async () => {
        const path = '/src/features/messenger/store/messenger-store.ts'
        ;(await import(path)).useMessengerStore().closeFullScreen()
      })
      await goTo(page, '/mesh')
      const card = page.getByTestId('mesh-privacy')
      await card.locator('summary').click()
      await expect(card).toContainText(contact.address)
      await card.getByRole('searchbox').fill('wrong')
      await expect(card).toContainText('Нет совпадений')
      await card.getByRole('searchbox').fill('MeshPilot')
      await expect(card).toContainText('Собеседник подтвердил')
      await chooseOption(card.getByRole('combobox'), 'meshcore')
      await expect(card).toContainText('Нет совпадений')
      await chooseOption(card.getByRole('combobox'), 'lxmf')
      await card.getByRole('checkbox').check()
      await card.getByLabel('Дата', { exact: true }).fill('2000-01-01')
      await expect(card).toContainText('Нет совпадений')
      await card.getByLabel('Дата', { exact: true }).fill('')
      await expect(card).toContainText('Собеседник подтвердил')
      await card.getByLabel('адрес LXMF', { exact: true }).fill(peer.binding.dest)
      await card.getByRole('button', { name: 'Заблокировать' }).click()
      await expect(card).toContainText('Заблокирован')
      await page.reload()
      await card.locator('summary').click()
      await expect(card.getByRole('checkbox')).toBeChecked()
      await expect(card).toContainText(peer.binding.dest)
      await card.getByRole('button', { name: 'Разблокировать' }).click()
      await expect(card).not.toContainText('Заблокирован')
    }
  )
  test(
    design + ' only acknowledges a received withdrawal on explicit request',
    async ({ page }) => {
      test.setTimeout(90000)
      const { panel, matrix } = await start(page, design, true)
      await expect(panel).toContainText('Получен отзыв адреса')
      expect(matrix.sent).toHaveLength(0)
      await panel.getByText('Сообщить о применении').click()
      await panel.getByText('Подтвердить', { exact: true }).click()
      await expect(panel).toContainText('Подтверждение отзыва отправлено')
      expect(matrix.sent).toHaveLength(1)
      expect(JSON.parse(matrix.sent[0]!).msgtype).toBe('m.encrypted')
    }
  )
}
