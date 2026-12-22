import { isJsonObject } from '@nextgen/barteron/ui'
import { createRegistration } from '@nextgen/pocketnet/registration'
import { isFatalRegistrationError } from '@nextgen/pocketnet/registration/user-info'
import { proxyPost } from '@nextgen/pocketnet/network'
import { createGuestRpc, proxies } from './rpc'

async function post<T>(host: string, path: string, body: object, signal: AbortSignal): Promise<T> {
  const server = proxies.find((s) => s.host === host)
  if (!server) throw new Error('network')
  return proxyPost(
    fetch,
    server,
    path,
    body,
    path.startsWith('rpc/') ? 45000 : 10000,
    signal,
    async (response) => {
      const json: unknown = await response.json()
      if (!isJsonObject(json)) throw new Error('network')
      if (!response.ok || json.error || json.result === 'error') {
        const code = isJsonObject(json.error) ? json.error.code : json.error
        if (code === 'uniq' && path === 'free/balance') return {} as T
        if (code === 'iplimit') throw new Error('limit')
        if (String(code).includes('captcha') || path === 'makecaptcha')
          throw new Error('wrongCaptcha')
        if (
          isFatalRegistrationError(
            Object.assign(new Error(JSON.stringify(json.error)), { code: Number(code) })
          )
        )
          throw new Error('taken')
        throw new Error('network')
      }
      return (json.data ?? json) as T
    }
  )
}

export const registration = createRegistration({
  hosts: proxies.map((server) => server.host),
  read: createGuestRpc,
  post,
})
export const { checkName, register } = registration
