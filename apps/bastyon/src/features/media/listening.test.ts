import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { bookmarks, clock, editBookmark, parseListeningTime } from '@/services/media/listening'
import { parsePostAudios } from '@/helpers/content/post-audios'
import { parseTimecodes } from '@/helpers/content/timecode-parser'
import { useSleepTimer } from './use-sleep-timer'

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

it('перемотка не обнуляет часы после суток и не принимает отметки вне записи', () => {
  for (const h of [24, 30, 50, 105]) {
    const time = h * 3600 + 90
    expect(clock(time)).toBe(h + ':01:30')
    expect(parseListeningTime(clock(time), time + 1)).toBe(time)
  }
  for (const bad of ['1:60', '1:60:00', '-1:30', '1:00:00', '00:00:60', '1:2:3', '0:00junk'])
    expect(parseListeningTime(bad, 3600)).toBeNull()
  expect(parseListeningTime('17:42:30', 0)).toBe(63750)
  const u = 'peertube://test.invalid/1/audio'
  expect(
    parsePostAudios([{ u, d: 180000 }, { u: 'peertube://test.invalid/2/audio' }], u)[0]?.duration
  ).toBe(180000)
})
it('закладки сохраняются в порядке времени отдельно для записи и аккаунта', () => {
  editBookmark('a', 'book', 120, 'Конец')
  editBookmark('a', 'book', 0, 'Вступление')
  editBookmark('a', 'book', 120, ' Глава ')
  expect(bookmarks('a', 'book')).toEqual([
    { time: 0, name: 'Вступление' },
    { time: 120, name: 'Глава' },
  ])
  expect(bookmarks('b', 'book')).toEqual([])
  expect(bookmarks('a', 'other')).toEqual([])
  editBookmark('a', 'book', 120, null)
  expect(bookmarks('a', 'book')).toHaveLength(1)
})
it('таймер останавливается на границе главы или записи и снимается вместе с плеером', () => {
  vi.useFakeTimers()
  const pause = vi.fn()
  const position = ref(40)
  const chapters = parseTimecodes('0:00 A\n1:00 B\n30:00:00 C')
  const scope = effectScope()
  const sleep = scope.run(() =>
    useSleepTimer(
      () => position.value,
      () => chapters,
      pause
    )
  )!
  sleep.set('chapter')
  expect(sleep.nativeOptions()).toEqual({ sleepPositionMs: 60000 })
  position.value = 60.1
  expect(pause).toHaveBeenCalledTimes(1)
  expect(sleep.active.value).toBe(false)
  position.value = 108001
  sleep.set('chapter')
  expect(sleep.nativeOptions()).toEqual({ sleepPositionMs: -1 })
  expect(sleep.ended()).toBe(true)
  expect(sleep.ended()).toBe(false)
  sleep.set(15)
  expect(sleep.nativeOptions()).toEqual({ sleepAtMs: Date.now() + 900000 })
  vi.advanceTimersByTime(899999)
  expect(pause).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(1)
  expect(pause).toHaveBeenCalledTimes(3)
  sleep.set(30)
  scope.stop()
  vi.advanceTimersByTime(1800000)
  expect(pause).toHaveBeenCalledTimes(3)
})
