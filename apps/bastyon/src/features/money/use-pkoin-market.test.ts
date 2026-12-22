import { describe, it, expect } from 'vitest'
import { marketPrices, nearestPriceIndex } from './use-pkoin-market'

describe('Котировки PKOIN', () => {
  it('сортирует валидные цены по времени и пропускает нули и поврежденные точки', () => {
    expect(marketPrices([null, [3, 1], [1, 2], [0, 0], [8, -3], [7, NaN], ['bad', 1]])).toEqual([
      [1, 2],
      [3, 1],
    ])
  })
  it('показывает ближайшую точку и ограничивает выбор концами графика', () => {
    const data = marketPrices([
      [1, 2],
      [10, 2],
      [12, 5],
    ])
    expect([-2, 1, 4, 8, 10, 12, 99].map((time) => nearestPriceIndex(data, time))).toEqual([
      0, 0, 0, 1, 1, 2, 2,
    ])
  })
})
