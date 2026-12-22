import type { MatrixClient } from 'matrix-js-sdk'
import { matrixFailure, syncErrorReason, type MatrixFailure } from './sync-error'

export async function loginWithRegistration(
  client: MatrixClient,
  userHex: string,
  passwordHash: string,
  device: string,
  onFailure?: (failure: MatrixFailure) => void
) {
  let response: { access_token?: string; user_id?: string; device_id?: string } | undefined
  const loginParams: {
    user: string
    password: string
    initial_device_display_name: string
  } = {
    user: userHex,
    password: passwordHash,
    initial_device_display_name: device,
  }
  let loginError: unknown
  try {
    response = await client.login('m.login.password', loginParams)
  } catch (error) {
    loginError = error
    // При недоступном сервере или ограничении запросов проверка имени и
    // регистрация не помогут. Оставляем исходную причину для диагностики.
    const { kind, status, code } = syncErrorReason(error)
    if (
      ['timeout', 'tor', 'network'].includes(kind) ||
      status === 429 ||
      code === 'M_LIMIT_EXCEEDED' ||
      (status && status >= 500)
    ) {
      onFailure?.(matrixFailure('login', error))
      return undefined
    }
  }

  if (!response?.access_token) {
    let stage: 'availability' | 'register' = 'availability'
    try {
      if (!(await client.isUsernameAvailable(loginParams.user))) {
        onFailure?.(matrixFailure('login', loginError))
        return undefined
      }
      stage = 'register'
      response = await client.register(loginParams.user, loginParams.password, null, {
        type: 'm.login.dummy',
      })
    } catch (error) {
      const { code } = syncErrorReason(error)
      onFailure?.(
        code === 'M_USER_IN_USE' && loginError
          ? matrixFailure('login', loginError)
          : matrixFailure(stage, error)
      )
      return undefined
    }
  }
  return response
}
