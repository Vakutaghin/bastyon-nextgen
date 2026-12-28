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
  // Оформленный HTML и обычный текст вставляет сам редактор.
  if (!article || data.types?.includes('text/html')) return null
  const text = data.getData?.('text/plain') || ''
  const block = /^(?:#{1,6}[ \t]|[-*+>] |\d+\. |`{3}|~~~)/m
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
    const text = (typeof source === 'string' ? source : await source.text()).replace(/\r\n?/g, '\n')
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
