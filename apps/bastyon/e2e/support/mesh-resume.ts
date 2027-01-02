import { chooseOption } from './choose-option'
import { expect, type Page } from '@playwright/test'
import type { RnsBridge } from './mock-mesh'

export async function checkRadioAutostart(page: Page) {
  const enabled = page.getByRole('checkbox', { name: /Подключать .* при входе в аккаунт/ })
  await expect(enabled).not.toBeChecked()
  await enabled.check()
  await expect(enabled).toBeChecked()
}

export async function checkDeliverySchedule(page: Page, rns: RnsBridge) {
  rns.emit({
    kind: 'announce',
    aspect: 'lxmf.propagation',
    dest: 'd1'.repeat(16),
    identity: 'd2'.repeat(16),
    name: 'Test relay',
    hops: 1,
  })
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Test relay' })
    .getByRole('button', { name: 'Использовать' })
    .click()
  const interval = page.getByRole('combobox', { name: /Получение сообщений/ })
  await expect(interval).toHaveJSProperty('value', '0')
  await chooseOption(interval, '15')
  await expect.poll(() => rns.syncs).toBe(1)
  const manual = page.getByRole('button', { name: 'Получить сообщения' })
  await expect(manual).toBeDisabled()
  rns.emit({ kind: 'sync', state: 'done', received: 1 })
  await expect(page.getByText('Получено 1 сообщение')).toBeVisible()
  await chooseOption(interval, '0')
  await manual.click()
  await expect.poll(() => rns.syncs).toBe(2)
  rns.emit({ kind: 'sync', state: 'failed', received: 0 })
  await expect(page.getByText('Узел доставки не ответил.')).toBeVisible()

  const status = page.getByRole('status')
  rns.syncError = 'unknown_command: rns_sync_confirmed'
  await manual.click()
  await expect(status.filter({ hasText: 'обновите приложение' })).toBeVisible()
  await expect(manual).toBeEnabled()
  rns.syncError = 'mesh_module_stopped'
  await manual.click()
  await expect(status.filter({ hasText: 'Модуль mesh-сетей остановился' })).toBeVisible()
  rns.syncError = undefined
  await manual.click()
  await expect.poll(() => rns.syncs).toBe(5)
  rns.emit({
    kind: 'sync',
    request: rns.syncRequest,
    state: 'failed',
    reason: 'rns_sync_refused',
    received: 0,
  })
  await expect(status.filter({ hasText: 'Узел доставки отказался' })).toBeVisible()
  await expect(manual).toBeEnabled()
  expect(rns.legacySyncs).toBe(0)
}
