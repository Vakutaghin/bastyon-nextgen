import { afterEach, expect, it, vi } from 'vitest'
import { DESIGN_KEY, readDesign } from './selection'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.removeItem(DESIGN_KEY)
})

it.each([
  [null, 'orbit'],
  ['', 'orbit'],
  ['orbit', 'orbit'],
  ['classic', 'classic'],
  ['obsolete', 'classic'],
] as const)('выбор дизайна при %j открывает %s без изменения данных', (saved, expected) => {
  if (saved !== null) localStorage.setItem(DESIGN_KEY, saved)
  expect(readDesign()).toBe(expected)
  expect(localStorage.getItem(DESIGN_KEY)).toBe(saved)
})

it('при отказе хранилища открывает Classic', () => {
  vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
    throw new Error('Storage unavailable')
  })
  expect(readDesign()).toBe('classic')
})
