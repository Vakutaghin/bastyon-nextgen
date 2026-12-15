import { describe, expect, it } from 'vitest'

import { filterTop, normalizeTopQuery } from './top-filter'

const ENTRIES = [
  { address: 'POrbitTestA', reputation: 900 },
  { address: 'POrbitTestB', reputation: 800 },
  { address: 'PUnknownTestC', reputation: 700 },
]
const NAMES: Record<string, string> = {
  POrbitTestA: 'Atlas',
  POrbitTestB: 'Beacon',
  // У третьего профиль ещё не догружен.
}
const nameOf = (address: string) => NAMES[address]

describe('filterTop', () => {
  it('пустой запрос — весь топ по местам', () => {
    expect(filterTop(ENTRIES, nameOf, '  ').map((r) => r.rank)).toEqual([1, 2, 3])
  })

  it('по имени без регистра и с @, место — из полного топа', () => {
    expect(filterTop(ENTRIES, nameOf, '@BEAC')).toEqual([{ entry: ENTRIES[1], rank: 2 }])
  })

  it('по адресу — и у тех, чьё имя ещё не пришло', () => {
    expect(filterTop(ENTRIES, nameOf, 'punkno').map((r) => r.rank)).toEqual([3])
  })

  it('ничего не нашлось — пусто', () => {
    expect(filterTop(ENTRIES, nameOf, 'нет такого')).toEqual([])
  })

  it('запрос: пробелы, @ и регистр', () => {
    expect(normalizeTopQuery('  @@Atlas ')).toBe('atlas')
  })
})
