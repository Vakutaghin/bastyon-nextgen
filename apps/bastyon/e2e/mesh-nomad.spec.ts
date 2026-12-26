import { test, expect } from '@playwright/test'
import { useMockNode } from './support/mock-node'
import { signInTestUser } from './support/designs'
import { DATA, goTo, installTauriMock, RnsBridge } from './support/mock-mesh'

class NomadBridge extends RnsBridge {
  events: Record<string, unknown>[] = []
  calls: Record<string, unknown>[] = []
  override async invoke(cmd: string, args: Record<string, unknown>) {
    if (cmd === 'rns_nomad') {
      const req = args.request as Record<string, unknown>
      this.calls.push(req)
      if (req.op === 'connect') return { value: { connected: true } }
      if (req.op === 'send') {
        if (req.kind === 10)
          this.events.push(
            { kind: 11, room: req.room, body: '', members: [] },
            {
              kind: 20,
              id: '1234',
              src: 'ed'.repeat(16),
              room: req.room,
              body: 'hello @Alice',
              nick: 'Bob',
            }
          )
        return { value: { id: '123' } }
      }
      if (req.op === 'poll') return { value: { events: this.events.splice(0) } }
    }
    return super.invoke(cmd, args)
  }
}
test.use({ locale: 'ru-RU' })
for (const design of ['classic', 'orbit']) {
  test(design + ' NomadNet cache, publishing and RRC in messenger', async ({ page }) => {
    test.setTimeout(90000)
    await useMockNode(page, DATA)
    await page.addInitScript((d) => localStorage.setItem('bastyon_design', d), design)
    await page.goto('/')
    await page.waitForSelector('#app > *', { timeout: 30000 })
    await page
      .getByRole('button', { name: 'Понятно' })
      .click({ timeout: 5000 })
      .catch(() => {})
    await signInTestUser(page)
    const bridge = new NomadBridge(page)
    const hub = 'ed'.repeat(16)
    bridge.pages['/page/index.mu'] = () =>
      '#!c=600\n`->Раздел\n`t\n|Код|Название|\n|:-|-:|\n|1|Страница|\n`t\n<`[Чат`rrc://' +
      hub +
      '/lab]'
    await installTauriMock(page, bridge)
    await goTo(page, '/mesh?net=reticulum')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('Запустить').click()
    const address = page.getByLabel('Открыть по адресу', { exact: true })
    await address.fill('ab'.repeat(16))
    await address.press('Enter')
    await button('Свернуть или раскрыть').click()
    await expect(page.getByRole('cell', { name: 'Страница' })).toBeVisible()
    await button('В закладки').click()
    delete bridge.pages['/page/index.mu']
    await button('Остановить').click()
    await expect(button('Запустить')).toBeVisible()
    await expect(button('Мой сайт')).toHaveCount(0)
    await button('Закладки').click()
    await page
      .getByRole('listitem')
      .filter({ hasText: '/page/index.mu' })
      .getByRole('button', { name: 'Открыть' })
      .click()
    await expect(page.getByText('Сохраненная копия')).toBeVisible()
    expect(bridge.pageRequests).toHaveLength(1)
    await button('Запустить').click()
    await expect(button('Мой сайт')).toBeVisible()
    await button('Закладки').click()
    await page
      .getByRole('listitem')
      .filter({ hasText: '/page/index.mu' })
      .getByRole('button', { name: 'Открыть' })
      .click()
    await button('Мой сайт').click()
    await page.getByPlaceholder('Название сайта').fill('Test')
    await page.getByLabel('Исходный текст Micron').fill('>Пример')
    await page.getByText('Предпросмотр', { exact: true }).click()
    await expect(page.getByText('Пример', { exact: true })).toBeVisible()
    page.once('dialog', (d) => d.accept())
    await button('Опубликовать').click()
    await button('Остановить публикацию').click()
    await expect(button('Опубликовать')).toBeEnabled()
    await button('Сайты').click()
    await button('Чат').click()
    await expect(page.getByPlaceholder('Адрес хаба или ссылка RRC')).toHaveValue(
      'rrc://' + hub + '/lab'
    )
    expect(bridge.calls.find((c) => c.op === 'connect')).toBeUndefined()
    await page.getByPlaceholder('Ник', { exact: true }).fill('Alice')
    page.once('dialog', (d) => d.accept())
    await page.getByPlaceholder('Ник', { exact: true }).press('Enter')
    await page
      .getByText(/#lab/)
      .first()
      .locator('xpath=ancestor::div[@class="row"][1]')
      .getByRole('button', { name: 'Открыть' })
      .click()
    await expect(page.getByText('hello @Alice', { exact: true }).last()).toBeVisible()
    const input = page.locator('textarea:visible').last()
    await input.fill('hello Bob')
    await input.press('Enter')
    await expect
      .poll(() =>
        bridge.calls.some(
          (c) => c.op === 'send' && c.text === 'hello Bob' && c.room === 'lab' && c.hub === hub
        )
      )
      .toBeTruthy()
    expect(bridge.sent).toEqual([])
  })
}
