import { DAY_BLOCKS, HOUR_BLOCKS, heightToTime, timeToHeight, type ChainAnchor } from './chain-time'
import type { PeriodRange } from './stats-period'

const SAMPLE_STEPS = [1, 7, 14, 30, 61, 91, 182]

/** Оба графика используют одни и те же блоки. Правая граница периода не входит в выборку. */
export function sampleHeights(range: PeriodRange, tip: ChainAnchor | null | undefined): number[] {
  const tipHeight = tip?.[0] ?? timeToHeight(Date.now())
  // Не запрашиваем самую свежую часть цепочки. Нода округляет высоту до десятков.
  const upper = Math.min(timeToHeight(range.to - 1, tip), tipHeight - HOUR_BLOCKS)
  const last = Math.floor(upper / 10) * 10
  const lower = timeToHeight(range.from, tip)
  const first = Math.ceil((lower + Number(heightToTime(lower, tip) < range.from)) / 10) * 10
  if (first > last) return []
  const days = (last - first) / DAY_BLOCKS
  const stride = (SAMPLE_STEPS.find((s) => days / s <= 40) ?? 365) * DAY_BLOCKS
  const heights: number[] = []
  // Суточные границы дают повторное использование выборки при смене периода.
  for (let h = Math.ceil(first / stride) * stride; h <= last; h += stride) heights.push(h)
  // В короткий период может попасть только одна суточная граница.
  if (heights.length < 2 && first !== last) return [first, last]
  if (!heights.length || last - heights[heights.length - 1]! > stride / 4) heights.push(last)
  return heights
}
