import { expect, test } from '@playwright/test'
import { useMockNode } from './support/mock-node'

// Запускаем через dev-сервер, чтобы вызывать те же команды, что и общие модули клиента.
test('подтверждение и капча делят контекст, фокус и стек окон', async ({ page }) => {
  test.setTimeout(90_000)
  await useMockNode(page, { profiles: [], posts: [], comments: [] })
  await page.goto('/')
  await page.waitForSelector('#app > *', { timeout: 60_000 })
  await page
    .getByRole('button', { name: 'Понятно' })
    .click({ timeout: 5_000 })
    .catch(() => {})

  await page.evaluate(async () => {
    const path = '/src/services/dialogs.ts'
    const { dialogs } = (await import(
      /* @vite-ignore */ path
    )) as typeof import('../src/services/dialogs')
    dialogs.confirm({
      title: 'Проверочное окно',
      okText: 'Продолжить',
      onOk: () => {
        document.body.dataset.result = 'confirmed'
      },
      onCancel: () => {
        document.body.dataset.result = 'cancelled'
      },
    })
  })
  const confirm = page.getByRole('dialog', { name: 'Проверочное окно' })
  const ok = confirm.getByRole('button', { name: 'Продолжить' })
  await expect(ok).toBeFocused()
  await page.evaluate(async () => {
    const path = '/src/services/dialogs.ts'
    const { showCaptchaModal } = (await import(
      /* @vite-ignore */ path
    )) as typeof import('../src/services/dialogs')
    void showCaptchaModal({
      captcha: { id: 'test', img: '<svg xmlns="http://www.w3.org/2000/svg"/>' },
      reason: 'registration',
    }).catch((error: Error) => {
      document.body.dataset.captcha = error.message
    })
  })
  const captcha = page.getByRole('dialog', { name: 'Регистрация аккаунта' })
  await expect(captcha.getByText('Введите текст с изображения')).toBeVisible()
  await captcha.getByRole('textbox').focus()
  await page.keyboard.press('Escape')
  await expect(page.locator('body')).toHaveAttribute('data-captcha', 'Captcha cancelled')
  await expect(captcha).toHaveCount(0)
  await expect(ok).toBeFocused()
  await expect(page.locator('body')).not.toHaveAttribute('data-result', /.+/)

  // Вызываем обработчик Android Back без реального устройства.
  expect(
    await page.evaluate(async () => {
      const path = '/src/composables/use-back-button.ts'
      const { handleBack } = (await import(
        /* @vite-ignore */ path
      )) as typeof import('../src/composables/use-back-button')
      return handleBack()
    })
  ).toBe(true)
  await expect(confirm).toHaveCount(0)
  await expect(page.locator('body')).toHaveAttribute('data-result', 'cancelled')
})
