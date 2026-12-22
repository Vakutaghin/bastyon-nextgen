import { t } from '@/i18n'

/**
 * Форматирует размер байтов в человекочитаемый вид:
 *  - <1 КБ — байты;
 *  - КБ/МБ/ГБ — 1 или 2 знака после запятой в зависимости от величины.
 */
export const formatFileSize = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1024) return `${bytes} ${t('appMsg.bytes.b')}`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} ${t('appMsg.bytes.kb')}`
  const mb = kb / 1024
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : mb.toFixed(0)} ${t('appMsg.bytes.mb')}`
  const gb = mb / 1024
  return `${gb < 10 ? gb.toFixed(2) : gb.toFixed(1)} ${t('appMsg.bytes.gb')}`
}
