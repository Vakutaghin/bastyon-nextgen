import { Capacitor } from '@capacitor/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n, setI18nLocale } from '@/i18n'
import { matrixDiagnostic, matrixFailureMessage } from './matrix-diagnostics'
import { matrixFailure } from '@nextgen/messenger/sync-error'

const initial = i18n.global.locale.value as 'ru' | 'en'

describe('пояснение при входе в мессенджер', () => {
  beforeEach(() => setI18nLocale('ru'))
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    setI18nLocale(initial)
  })

  it('различает отказ во входе, сетевой сбой, таймаут и ошибку регистрации', () => {
    const failure = matrixFailure('login', { httpStatus: 403, errcode: 'M_FORBIDDEN' })
    expect(matrixFailureMessage(failure)).toContain('отклонил вход')
    expect(matrixFailureMessage(matrixFailure('register', { httpStatus: 403 }))).toContain(
      'ошибкой 403'
    )
    expect(matrixFailureMessage(matrixFailure('login', { name: 'TimeoutError' }))).toContain(
      'не ответил вовремя'
    )
    expect(matrixFailureMessage(matrixFailure('login', { name: 'ConnectionError' }))).toContain(
      'нет связи'
    )
    setI18nLocale('en')
    expect(matrixFailureMessage(failure)).toContain('rejected sign-in')
  })

  it('identifies Matrix as the source of a sync timeout', () => {
    expect(matrixDiagnostic(matrixFailure('sync', { name: 'TimeoutError' }))).toContain(
      'Matrix sync timeout'
    )
  })

  it.each(['web', 'ios', 'android'])(
    'оставляет только безопасные сведения, платформа %s',
    (platform) => {
      vi.spyOn(Capacitor, 'getPlatform').mockReturnValue(platform)
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-01-02T12:00:00Z'))
      const failure = matrixFailure('availability', {
        httpStatus: 502,
        errcode: 'M_PRIVATE',
        message: 'https://test.invalid/?token=secret',
      })
      expect(matrixDiagnostic(failure)).toBe(
        'availability HTTP 502 | Bastyon ' +
          __APP_VERSION__ +
          ' ' +
          platform +
          ' | 2026-01-02T12:00:00.000Z'
      )
    }
  )
})
