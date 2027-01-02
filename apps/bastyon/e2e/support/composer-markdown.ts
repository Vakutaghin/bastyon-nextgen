import { expect, type Locator } from '@playwright/test'

async function paste(target: Locator, text: string, file = true, html = '') {
  await target.focus()
  await target.evaluate(
    (el, value) => {
      const data = new DataTransfer()
      if (value.file) data.items.add(new File([value.text], 'draft.MD', { type: 'text/plain' }))
      else data.setData('text/plain', value.text)
      if (value.html) data.setData('text/html', value.html)
      el.dispatchEvent(
        new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data })
      )
    },
    { text, file, html }
  )
}

export async function checkMarkdownPaste(composer: Locator) {
  const field = composer.locator('textarea').first()
  await field.evaluate((el) => {
    const data = new DataTransfer()
    data.items.add(new File(['Заметка'], 'note.md'))
    el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
  })
  await expect(field).toHaveValue('Заметка')
  await field.fill('До ... после')
  await field.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(3, 6))
  const text = '## Заголовок\n\nЕсть **план**\n\n- Раз\n- Два'
  await paste(field, text)
  await expect(field).toHaveValue('До ' + text + ' после')
  const article = composer.getByRole('button', { name: 'Статья', exact: true })
  await article.click()
  const body = composer.locator('.ProseMirror')
  await paste(body, text)
  await expect(body.locator('h2')).toHaveText('Заголовок')
  await expect(body.locator('strong')).toHaveText('план')
  await expect(body.locator('li')).toHaveCount(2)
  await paste(body, '## Еще один раздел', false)
  await expect(body.locator('h2')).toHaveCount(2)
  await paste(body, '## Из буфера', false, '<pre><code>## Из буфера</code></pre>')
  await expect(body.locator('h2')).toHaveCount(3)
  await expect(body).not.toContainText('##')
  await composer.getByRole('button', { name: 'Пост', exact: true }).click()
  await expect(field).toHaveValue('До ' + text + ' после')
  await article.click()
  await expect(body.locator('strong')).toHaveText('план')
}

export async function checkArticleTools(composer: Locator) {
  const page = composer.page()
  const button = (name: string) => composer.getByRole('button', { name, exact: true })
  await button('Статья').click()
  const body = composer.locator('.ProseMirror')
  await composer.getByPlaceholder('Заголовок статьи').fill('Моя статья')
  await body.focus()
  await page.keyboard.insertText('### Вступление')
  await expect(body).toHaveText('### Вступление')
  await body.selectText()
  await page.getByRole('button', { name: 'Преобразовать выделение из Markdown' }).click()
  await expect(body.locator('h3')).toHaveText('Вступление')
  await body.press('End')
  await composer.locator('input[accept*=".md"]').setInputFiles({
    name: 'chapter.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('## Глава\n\n**Рассказ**'),
  })
  await expect(body.locator('h2')).toHaveText('Глава')
  const cover = composer.locator('input[type=file][aria-label="Добавить обложку"]')
  const image = composer.getByTestId('article-heading').locator('img:visible')
  await cover.setInputFiles('e2e/fixtures/test-video.jpg')
  await expect(image).toBeVisible()
  const original = await image.getAttribute('src')
  await button('Обрезка').click()
  const apply = page.getByRole('button', { name: 'Применить', exact: true }).last()
  await expect(apply).toBeVisible()
  await apply.click()
  await expect(image).not.toHaveAttribute('src', original!)
  await page.setViewportSize({ width: 360, height: 740 })
  await expect(button('Предпросмотр')).toBeInViewport({ ratio: 0.98 })
  await button('Предпросмотр').click()
  const preview = composer.getByTestId('article-preview-body')
  await expect(body).toBeHidden()
  await expect(preview).toContainText('Моя статья')
  await expect(preview).toContainText('Глава')
  await expect(preview).not.toContainText('##')
  await expect(preview.locator('strong,b')).toHaveText('Рассказ')
  await expect(image).toBeVisible()
  await button('К редактированию').click()
  await expect(body.locator('h3')).toHaveText('Вступление')
  await cover.setInputFiles('e2e/fixtures/test-video.jpg')
  await expect(image).toHaveAttribute('src', original!)
  await button('Удалить обложку').click()
  await expect(image).toHaveCount(0)
}
