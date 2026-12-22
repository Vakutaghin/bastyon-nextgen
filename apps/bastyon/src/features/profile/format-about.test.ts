import { describe, expect, it } from 'vitest'
import { formatAbout, formatReputation } from './format-about'

describe('formatReputation', () => {
  it('показывает только целую часть числа или строки от ноды', () => {
    expect(formatReputation(345.67)).toBe('345')
    expect(formatReputation('99.99')).toBe('99')
    expect(formatReputation('12')).toBe('12')
    expect(formatReputation(-12.9)).toBe('-12')
    expect(formatReputation(-0.9)).toBe('0')
  })

  it('для пустых и некорректных значений показывает ноль', () => {
    expect(formatReputation(undefined)).toBe('0')
    expect(formatReputation('abc')).toBe('0')
    expect(formatReputation(Infinity)).toBe('0')
  })
})

describe('formatAbout', () => {
  it('экранирует разметку и делает ссылки кликабельными', () => {
    expect(formatAbout('<b>горы</b> www.example.org')).toBe(
      '&lt;b&gt;горы&lt;/b&gt; <a href="https://www.example.org" target="_blank" rel="noopener noreferrer">www.example.org</a>'
    )
  })
})
