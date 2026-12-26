import { t } from '@/i18n'
import { detectPlatform } from '@/helpers/usage-stats/usage-beat'
import { Capacitor } from '@capacitor/core'
import { isTauri } from '@/helpers/common/runtime-environment'
import { CURRENT_APP_VERSION } from '@/helpers/changelog/changelog-loader'
import type { MatrixFailure } from '@nextgen/messenger/sync-error'

/** Строка в баннере и в буфере одинакова. Время фиксируем в момент сбоя. */
export function matrixDiagnostic(failure: MatrixFailure): string {
  // В браузере тоже есть window.Capacitor, поэтому смотрим на платформу моста.
  const native = Capacitor.getPlatform()
  const platform = isTauri()
    ? detectPlatform(navigator.userAgent, 'desktop')
    : native === 'android' || native === 'ios'
      ? native
      : 'web'
  const { stage, detail, retryAfterMs } = failure
  const retry = retryAfterMs ? ' retry=' + retryAfterMs + 'ms' : ''
  return [
    (stage === 'sync' ? 'Matrix ' : '') + stage + ' ' + detail + retry,
    'Bastyon ' + CURRENT_APP_VERSION + ' ' + platform,
    new Date().toISOString(),
  ].join(' | ')
}

/** Вызывается при отрисовке, чтобы смена языка обновила и висящий баннер. */
export function matrixFailureMessage(failure: MatrixFailure): string {
  const { stage, status, kind, code } = failure
  const login = stage !== 'sync'
  const title = t(login ? 'appMsg.messenger.loginFailed' : 'appMsg.messenger.syncError')
  if (login && (status === 429 || code === 'M_LIMIT_EXCEEDED'))
    return t('appMsg.messenger.loginLimited')
  if (login && stage === 'login' && (status === 403 || code === 'M_FORBIDDEN'))
    return t('appMsg.messenger.loginRejected')
  const why = {
    network: 'appMsg.messenger.syncErrorNetwork',
    timeout: 'appMsg.messenger.syncErrorTimeout',
    server: status ? 'appMsg.messenger.syncErrorServer' : '',
    token: login ? '' : 'appMsg.messenger.syncErrorToken',
    tor: 'appMsg.messenger.syncErrorTor',
    unknown: '',
  }[kind]
  return why ? title + ': ' + t(why, { status: status ?? '' }) : title
}
