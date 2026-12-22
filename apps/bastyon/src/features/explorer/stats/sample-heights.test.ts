import { describe, expect, it } from 'vitest'
import { heightToTime, type ChainAnchor } from './chain-time'
import { sampleHeights } from './sample-heights'
const tip: ChainAnchor = [4_100_000, 1794151552]
const time = (height: number) => heightToTime(height, tip)

describe('выборка выпуска монет и сложности', () => {
  it('ограничена обеими датами даже для давно прошедшего месяца', () => {
    const range = { from: time(3_000_000) + 1, to: time(3_040_000) }
    const heights = sampleHeights(range, tip)
    expect(heights.length).toBeGreaterThan(25)
    expect(heights.every((h) => time(h) >= range.from && time(h) < range.to)).toBe(true)
    expect(heights).toEqual([...new Set(heights)].sort((a, b) => a - b))
  })
  it('дает две точки внутри одних суток и исключает следующий блок', () => {
    expect(sampleHeights({ from: time(3_000_000) + 1, to: time(3_000_100) }, tip)).toEqual([
      3_000_010, 3_000_090,
    ])
  })
  it('не расширяет период до вершины и не захватывает последний час', () => {
    expect(sampleHeights({ from: time(tip[0] - 40), to: time(tip[0]) }, tip)).toEqual([])
    const recent = sampleHeights({ from: time(tip[0] - 200), to: time(tip[0]) }, tip)
    expect(recent[recent.length - 1]).toBe(tip[0] - 60)
  })
})
