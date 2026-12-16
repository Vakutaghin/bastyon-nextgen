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
  await expect(interval).toHaveValue('0')
  await interval.selectOption('15')
  await expect.poll(() => rns.syncs).toBe(1)
  const manual = page.getByRole('button', { name: 'Получить сообщения' })
  await expect(manual).toBeDisabled()
  rns.emit({ kind: 'sync', state: 'done', received: 1 })
  await expect(page.getByText('Получено 1 сообщение')).toBeVisible()
  await interval.selectOption('0')
  await manual.click()
  await expect.poll(() => rns.syncs).toBe(2)
  rns.emit({ kind: 'sync', state: 'failed', received: 0 })
  await expect(page.getByText('Узел доставки не ответил.')).toBeVisible()
}
