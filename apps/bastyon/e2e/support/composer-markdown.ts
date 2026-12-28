import { expect, type Locator } from '@playwright/test'

async function paste(target: Locator, text: string, file = true) {
  await target.focus()
  await target.evaluate(
    (el, value) => {
      const data = new DataTransfer()
      if (value.file) data.items.add(new File([value.text], 'draft.MD', { type: 'text/plain' }))
      else data.setData('text/plain', value.text)
      el.dispatchEvent(
        new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data })
      )
    },
    { text, file }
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
  await composer.getByRole('button', { name: 'Пост', exact: true }).click()
  await expect(field).toHaveValue('До ' + text + ' после')
  await article.click()
  await expect(body.locator('strong')).toHaveText('план')
}
