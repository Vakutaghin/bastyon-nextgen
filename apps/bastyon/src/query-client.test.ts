import { describe, expect, it, vi } from 'vitest'

import { OfflineError } from '@nextgen/pocketnet/network'
import { noteReachable, noteUnreachable, UnreachableError } from '@/helpers/api/reachability'
import { TorNotReadyError } from '@/helpers/tor/tor-gate'
import { queryClient, resumeTorQueries, shouldRetryQuery } from './query-client'

describe('shouldRetryQuery', () => {
  it('без сети не повторяет — экран сразу показывает «Нет сети»; прочие ошибки — дважды', () => {
    expect(shouldRetryQuery(0, new OfflineError('feed'))).toBe(false)
    // Сеть есть, а прокси молчат и на пинг: повтор через секунду дал бы то же.
    expect(shouldRetryQuery(0, new UnreachableError('feed'))).toBe(false)
    expect(shouldRetryQuery(0, new Error('node down'))).toBe(true)
    expect(shouldRetryQuery(1, new Error('node down'))).toBe(true)
    expect(shouldRetryQuery(2, new Error('node down'))).toBe(false)
  })
})

describe('связь вернулась', () => {
  it('Ready будит только активные чтения, прерванные маршрутом', async () => {
    const error = new TorNotReadyError('timeout')
    expect(shouldRetryQuery(0, error)).toBe(false)
    const refetch = vi.spyOn(queryClient, 'refetchQueries').mockResolvedValue()
    await resumeTorQueries()
    const [filters, options] = refetch.mock.calls[0]!
    expect(filters).toMatchObject({ type: 'active' })
    expect(options).toEqual({ cancelRefetch: false })
    const predicate = (filters as { predicate: (q: unknown) => boolean }).predicate
    expect(predicate({ state: { status: 'error', error } })).toBe(true)
    expect(predicate({ state: { status: 'success' } })).toBe(false)
    expect(predicate({ state: { status: 'error', error: new Error('invalid') } })).toBe(false)
    refetch.mockRestore()
  })

  it('сеть есть, а Bastyon молчал — ответил: упавшие видимые запросы повторяются сами', async () => {
    const refetch = vi.spyOn(queryClient, 'refetchQueries').mockResolvedValue()
    noteUnreachable()
    expect(refetch).not.toHaveBeenCalled()
    noteReachable()
    expect(refetch).toHaveBeenCalledTimes(1)
    const [filters, options] = refetch.mock.calls[0]!
    expect(filters).toMatchObject({ type: 'active' })
    expect(options).toEqual({ cancelRefetch: false })
    const predicate = (filters as { predicate: (q: unknown) => boolean }).predicate
    expect(predicate({ state: { status: 'error' } })).toBe(true)
    expect(predicate({ state: { status: 'success' } })).toBe(false)

    // Связь и не пропадала — `online` повторяет сразу, как раньше.
    window.dispatchEvent(new Event('online'))
    expect(refetch).toHaveBeenCalledTimes(2)
    refetch.mockRestore()
  })
})
