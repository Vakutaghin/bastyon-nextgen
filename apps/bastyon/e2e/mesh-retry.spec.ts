import { test, expect } from '@playwright/test'
import { signRevocation } from '../src/mesh/binding'
import { MeshMatrix, contact, openRoom } from './support/mesh-matrix'
import { attachPeer, meshPeer } from './support/mesh-peer'

test.use({ locale: 'ru-RU' })

for (const design of ['classic', 'orbit']) {
  test(
    design + ' checks the original route before retrying an unconfirmed LXMF send',
    async ({ page }) => {
      test.setTimeout(90000)
      const peer = await meshPeer('lxmf')
      const matrix = new MeshMatrix(peer.binding)
      await matrix.firstStart(page)
      if (design === 'orbit') {
        await page.evaluate(() => localStorage.setItem('bastyon_design', 'orbit'))
        await matrix.attach(page)
        await page.reload()
        await page.waitForSelector('#app > *', { state: 'attached' })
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
        await openRoom(page)
      }
      page.setDefaultTimeout(15000)
      const radio = await attachPeer(page, peer)
      await radio.connect()
      await page.evaluate(async () => {
        const path = '/src/features/messenger/store/messenger-store.ts'
        ;(await import(path)).useMessengerStore().isFullScreen = true
      })
      await page.getByRole('button', { name: 'Через mesh-сеть', exact: true }).click()
      const input = page.getByPlaceholder('Введите сообщение...')
      const text = 'Already at the peer'
      await input.fill(text)
      await input.press('Enter')
      await expect.poll(peer.received).toEqual([text])
      const owner = await page.evaluate(async () => {
        const rns = '/src/mesh/store/reticulum-store.ts'
        const chat = '/src/mesh/store/mesh-chat-store.ts'
        await (await import(rns)).useReticulumStore().stop()
        return (await import(chat)).useMeshChatStore().account as string
      })
      await radio.connect()
      await page.getByRole('button', { name: 'Через сервер', exact: true }).click()
      const retry =
        design === 'classic'
          ? page.getByTestId('retry-send')
          : page.getByTestId('chat-history').getByRole('button', { name: 'Повторить', exact: true })
      const prompt = page.getByRole('dialog', { name: 'Повторить через тот же узел?' })
      await retry.click()
      await prompt.getByRole('button', { name: 'Отмена' }).click()
      await expect(prompt).toHaveCount(0)
      expect(peer.received()).toEqual([text])
      await retry.click()
      await expect(prompt).toContainText('Повтор может создать копию')
      const proof = signRevocation(contact, owner, 'lxmf', peer.binding.ts + 1)
      expect(
        await page.evaluate(
          async ({ proof, address }) => {
            const path = '/src/mesh/store/mesh-routes-store.ts'
            return (await import(path)).useMeshRoutesStore().receiveRevocation(proof, address)
          },
          { proof, address: contact.address }
        )
      ).toBe(true)
      await prompt.getByRole('button', { name: 'Повторить', exact: true }).click()
      await expect(prompt).toHaveCount(0)
      expect(peer.received()).toEqual([text])
      await expect(page.getByText(/Повтор отменен. Исходный маршрут/).first()).toBeVisible()
      expect(matrix.sent).toEqual([])
    }
  )
}
