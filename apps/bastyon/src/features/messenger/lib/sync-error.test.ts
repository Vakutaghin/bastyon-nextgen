// Причина ошибки синка — из того, что matrix-js-sdk кладёт в событие 'sync'.

import { describe, expect, it } from 'vitest'
import { matrixFailure, syncErrorReason } from '@nextgen/messenger/sync-error'

class ConnectionError extends Error {
  override get name() {
    return 'ConnectionError'
  }
}

describe('syncErrorReason', () => {
  it('сервер сбросил вход — token', () => {
    expect(syncErrorReason({ httpStatus: 401, errcode: 'M_UNKNOWN_TOKEN' })).toMatchObject({
      kind: 'token',
      detail: 'HTTP 401 M_UNKNOWN_TOKEN',
    })
  })

  it('ответ с ошибкой — код и errcode', () => {
    expect(syncErrorReason({ httpStatus: 502 })).toEqual({
      kind: 'server',
      status: 502,
      detail: 'HTTP 502',
    })
    expect(syncErrorReason({ httpStatus: 429, errcode: 'M_LIMIT_EXCEEDED' }).detail).toBe(
      'HTTP 429 M_LIMIT_EXCEEDED'
    )
  })

  it('нет связи и таймаут', () => {
    expect(syncErrorReason(new ConnectionError('fetch failed: Failed to fetch'))).toEqual({
      kind: 'network',
      detail: 'network',
    })
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' })
    expect(syncErrorReason(abort).kind).toBe('timeout')
    // Нативный HTTP Android.
    const native = new ConnectionError('fetch failed: SocketTimeoutException: timeout')
    expect(syncErrorReason(native)).toEqual({ kind: 'timeout', detail: 'timeout' })
  })

  it('Tor не готов — и напрямую, и внутри ConnectionError', () => {
    expect(syncErrorReason(Object.assign(new Error('x'), { name: 'TorNotReadyError' })).kind).toBe(
      'tor'
    )
    expect(
      syncErrorReason(new ConnectionError('fetch failed: Tor is enabled but failed; refusing')).kind
    ).toBe('tor')
  })

  it('неизвестная ошибка не раскрывает текст', () => {
    expect(syncErrorReason(undefined)).toEqual({ kind: 'unknown', detail: 'unknown' })
    expect(syncErrorReason(new TypeError('boom')).detail).toBe('TypeError')
  })

  it('не включает URL, тело ответа или неизвестные коды даже при ошибке самого SDK', () => {
    const message = 'SSLHandshakeException https://test.invalid/?token=secret'
    expect(matrixFailure('sync', new ConnectionError(message)).detail).toBe('tls')
    const error = { name: 'secret', message, errcode: 'M_SECRET', httpStatus: 502 }
    expect(JSON.stringify(matrixFailure('init', error))).not.toMatch(/secret|invalid/i)
    expect(matrixFailure('login', { ...error, httpStatus: NaN }).detail).toBe('unknown')
  })

  it('повтор входа учитывает задержку сервера, ошибочное значение игнорируется', () => {
    const limit = { httpStatus: 429, errcode: 'M_LIMIT_EXCEEDED' }
    expect(matrixFailure('login', { ...limit, getRetryAfterMs: () => 22000 }).retryAfterMs).toBe(
      22000
    )
    for (const delay of [NaN, -1, 0, 2 ** 31]) {
      expect(
        matrixFailure('login', { ...limit, getRetryAfterMs: () => delay }).retryAfterMs
      ).toBeUndefined()
    }
    expect(
      matrixFailure('login', {
        ...limit,
        getRetryAfterMs: () => {
          throw Error()
        },
      }).retryAfterMs
    ).toBeUndefined()
  })
})
