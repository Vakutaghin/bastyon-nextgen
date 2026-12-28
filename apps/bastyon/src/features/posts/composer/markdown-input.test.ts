import { describe, expect, it, vi } from 'vitest'
import { renderArticleMarkdown } from './article-markdown'
import { markdownSource, readMarkdown } from './markdown-input'

vi.mock('@/i18n', () => ({ t: (key: string) => key }))
vi.mock('@/services/toast/app-toast', () => ({ appToast: { error: vi.fn() } }))

function transfer(values: Record<string, string>, ...files: File[]) {
  return {
    files,
    types: Object.keys(values),
    getData: (type: string) => values[type] || '',
  } as unknown as DataTransfer
}

describe('Вставка Markdown', () => {
  it('файл с пустым MIME, переносы Windows и отдельный формат буфера', async () => {
    const file = new File(['Строка\r\nТекст'], 'draft.markdown')
    expect(markdownSource(transfer({}, file))).toBe(file)
    expect(await readMarkdown(file)).toBe('Строка\nТекст')
    expect(markdownSource(transfer({ 'text/markdown': '*текст*' }))).toBe('*текст*')
  })

  it('сохраняет стандартную вставку картинок, текста и готового HTML', () => {
    expect(markdownSource(transfer({}, new File(['image'], 'view.png')), true)).toBeNull()
    expect(markdownSource(transfer({ 'text/plain': '## Тема' }))).toBeNull()
    expect(markdownSource(transfer({ 'text/plain': 'Пример' }), true)).toBeNull()
    expect(
      markdownSource(transfer({ 'text/plain': '**Пример**', 'text/html': '<b>Пример</b>' }), true)
    ).toBeNull()
  })

  it('не подменяет выделенный текст пустым, двоичным или слишком большим файлом', async () => {
    expect(await readMarkdown('   ')).toBeUndefined()
    expect(await readMarkdown('a\0b')).toBeUndefined()
    expect(await readMarkdown(new File(['12345'], 'doc.md'), 4)).toBeUndefined()
  })

  it('экранирует HTML и не загружает удалённые картинки из документа', () => {
    const html = renderArticleMarkdown(
      '<img src="a">\n\n![Рисунок](https://example.invalid/a.png)\n\n[ссылка](javascript:alert(1))'
    )
    expect(html).toContain('&lt;img')
    expect(html).toContain('Рисунок')
    expect(html).not.toMatch(/<img|href="javascript:/i)
  })
})
