import { t } from '@/i18n'
import { appToast } from '@/services/toast/app-toast'
import { ARTICLE_SIZE_LIMIT } from '../composer-constants'

/** Данные буфера доступны только во время события, до первого await. */
export function markdownSource(data: DataTransfer | null, article = false): File | string | null {
  if (!data) return null
  if (data.files?.length) {
    const file = data.files[0]
    return data.files.length === 1 &&
      file &&
      (/\.(md|markdown)$/i.test(file.name) || file.type === 'text/markdown')
      ? file
      : null
  }
  const source = data.getData?.('text/markdown')
  if (source) return source
  if (!article) return null
  const text = (data.getData?.('text/plain') || '').replace(/^\uFEFF/, '')
  // Браузер и редакторы кода часто копируют исходник сразу в двух форматах.
  // Отдаем приоритет Markdown, только если маркеры видны и в HTML.
  const heading = /^ {0,3}#{1,6}[ \t\u00a0]+(?=\S)/m
  if (data.types?.includes('text/html')) {
    if (!heading.test(text)) return null
    const template = document.createElement('template')
    template.innerHTML = data.getData('text/html')
    for (const node of template.content.querySelectorAll(
      'br, div, p, pre, li, h1, h2, h3, h4, h5, h6'
    ))
      node.before('\n')
    if (!heading.test(template.content.textContent || '')) return null
  }
  const block = /^ {0,3}(?:#{1,6}[ \t\u00a0]|[-*+>] |\d+\. |`{3}|~~~)/m
  const inline = /\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\//
  return block.test(text) || inline.test(text) ? text : null
}

export async function readMarkdown(source: File | string, limit = ARTICLE_SIZE_LIMIT) {
  // Ограничиваем файл до чтения, учитывая многобайтные символы UTF-8.
  if (typeof source !== 'string' && source.size > limit * 4) {
    appToast.error({ message: t('postMsg.validation.tooLarge') })
    return
  }
  try {
    const text = (typeof source === 'string' ? source : await source.text())
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n')
      .replace(/^( {0,3}#{1,6})\u00a0/gm, '$1 ')
    if (text.length > limit) {
      appToast.error({ message: t('postMsg.validation.tooLarge') })
      return
    }
    if (text.trim() && !text.includes('\0')) return text
  } catch {
    // Файл из буфера мог стать недоступен.
  }
  appToast.error({ message: t('postComposer.markdownFailed') })
}
