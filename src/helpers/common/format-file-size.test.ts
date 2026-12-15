import { describe, it, expect, beforeAll } from 'vitest'
import { setI18nLocale } from '@/i18n'
import { formatFileSize } from './format-file-size'

// formatFileSize резолвит единицы (Б/КБ/МБ/ГБ) через i18n; фиксируем 'ru'.
beforeAll(() => setI18nLocale('ru'))

describe('formatFileSize', () => {
  it('formats bytes under 1KB', () => {
    expect(formatFileSize(0)).toBe('0 Б')
    expect(formatFileSize(512)).toBe('512 Б')
  })

  it('formats KB with adaptive precision', () => {
    expect(formatFileSize(1024)).toBe('1.0 КБ')
    expect(formatFileSize(2048)).toBe('2.0 КБ')
    expect(formatFileSize(500 * 1024)).toBe('500 КБ')
  })

  it('formats MB and GB', () => {
    expect(formatFileSize(1.5 * 1024 * 1024)).toBe('1.5 МБ')
    expect(formatFileSize(50 * 1024 * 1024)).toBe('50 МБ')
    expect(formatFileSize(1.5 * 1024 * 1024 * 1024)).toBe('1.50 ГБ')
  })

  it('returns empty for invalid', () => {
    expect(formatFileSize(NaN)).toBe('')
    expect(formatFileSize(-1)).toBe('')
  })
})
