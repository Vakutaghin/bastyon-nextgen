/**
 * Аутентификация в Matrix: вывод пароля из приватного ключа (двойной SHA256 —
 * единственная CryptoJS-обёртка matrix-service), нормализация адреса и протокол
 * login → (fallback) register. Вынесено из `MatrixService` чистыми функциями,
 * чтобы покрыть тестами без поднятия SDK-клиента (см. CODE_AUDIT.md §1).
 */
import CryptoJS from 'crypto-js'
import { syncErrorReason } from '../../lib/sync-error'

import type { KeyPair } from '@/blockchain/types/keys'
import { isValidAddress } from '@/blockchain/core/addresses'
import { Buffer } from 'buffer'
import type { MatrixClient as SdkMatrixClient } from 'matrix-js-sdk'

/**
 * Пароль Matrix = SHA256(SHA256(privateKeyHex)). Совпадает с bastyon-chat:
 * сервер хранит хэш, приватный ключ наружу не уходит.
 */
export function deriveMatrixPassword(privateKeyHex: string): string {
  return CryptoJS.SHA256(CryptoJS.SHA256(privateKeyHex)).toString(CryptoJS.enc.Hex)
}

/**
 * Если адрес пришёл как hex-кодированная строка валидного Pocketnet-адреса —
 * декодирует обратно в адрес; иначе возвращает as-is (trimmed).
 */
export function normalizeLoginAddress(address: string): string {
  if (!address) return address
  const trimmed = address.trim()
  const looksHex = /^[0-9a-fA-F]+$/.test(trimmed) && trimmed.length % 2 === 0
  if (!looksHex) return trimmed
  try {
    const decoded = Buffer.from(trimmed, 'hex').toString('utf8')
    if (decoded && isValidAddress(decoded)) return decoded
  } catch {
    return trimmed
  }
  return trimmed
}

/** Подмножество ответа login/register, которое читает MatrixService. */
export interface MatrixLoginResponse {
  access_token?: string
  user_id?: string
  device_id?: string
}

export interface MatrixLoginParams {
  /** hex(адрес).toLowerCase() — имя пользователя в Matrix. */
  userHex: string
  /** Готовый пароль (если логин по паролю напрямую). */
  password: string
  /** KeyPair — пароль выведется из приватного ключа, с fallback на register. */
  keyPair: KeyPair | null
  /** SSO/одноразовый токен (приоритетнее keyPair/password). */
  loginToken?: string
  onFailure?: (detail: string) => void
}

/** Сообщение исключения и URL могут содержать данные входа. Оставляем только категорию и код. */
export function loginFailureDetail(
  stage: 'login' | 'register' | 'availability' | 'init',
  error: unknown
): string {
  const { kind, status, code } = syncErrorReason(error)
  const http =
    status && Number.isInteger(status) && status >= 100 && status <= 599 ? 'HTTP ' + status : kind
  const reason =
    code &&
    [
      'M_FORBIDDEN',
      'M_LIMIT_EXCEEDED',
      'M_USER_IN_USE',
      'M_UNKNOWN_TOKEN',
      'M_USER_DEACTIVATED',
    ].includes(code)
      ? ' ' + code
      : ''
  return stage + ' ' + http + reason
}

/**
 * Выполняет вход на `client` (временный SDK-клиент) по одному из способов:
 * m.login.token, либо m.login.password из KeyPair (с авто-register, если юзера
 * ещё нет), либо прямой пароль. Возвращает ответ сервера или undefined.
 */
export async function performMatrixLogin(
  client: SdkMatrixClient,
  params: MatrixLoginParams
): Promise<MatrixLoginResponse | undefined> {
  const { userHex, password, keyPair, loginToken } = params
  let response: MatrixLoginResponse | undefined

  if (loginToken) {
    response = await client.login('m.login.token', {
      token: loginToken,
      user: userHex,
    })
  } else if (keyPair) {
    const privateKeyHex = keyPair.privateKey.toString('hex')
    const passwordHash = deriveMatrixPassword(privateKeyHex)

    const loginParams: {
      user: string
      password: string
      initial_device_display_name: string
    } = {
      user: userHex,
      password: passwordHash,
      initial_device_display_name: 'Bastyon Web',
    }
    let loginError: unknown
    try {
      response = await client.login('m.login.password', loginParams)
    } catch (error) {
      loginError = error
      // При недоступном сервере или ограничении запросов проверка имени и
      // регистрация не помогут. Оставляем исходную причину для диагностики.
      const { kind, status } = syncErrorReason(error)
      if (
        ['timeout', 'tor', 'network'].includes(kind) ||
        status === 429 ||
        (status && status >= 500)
      ) {
        params.onFailure?.(loginFailureDetail('login', error))
        return undefined
      }
    }

    if (!response?.access_token) {
      let stage: 'availability' | 'register' = 'availability'
      try {
        if (!(await client.isUsernameAvailable(loginParams.user))) {
          params.onFailure?.(loginFailureDetail('login', loginError))
          return undefined
        }
        stage = 'register'
        response = await client.register(loginParams.user, loginParams.password, null, {
          type: 'm.login.dummy',
        })
      } catch (error) {
        const { code } = syncErrorReason(error)
        params.onFailure?.(
          code === 'M_USER_IN_USE' && loginError
            ? loginFailureDetail('login', loginError)
            : loginFailureDetail(stage, error)
        )
        return undefined
      }
    }
  } else if (password) {
    response = await client.login('m.login.password', {
      user: userHex,
      password,
    })
  }

  return response
}
