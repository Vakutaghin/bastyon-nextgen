/**
 * Стратегии fetch'а в зависимости от окружения и URL:
 * - Same-origin → browser fetch (Vite dev proxy продолжает работать)
 * - Tor включён → torFetch (команда Tauri или плагин Tor на Android); пока Tor не готов — ждём,
 *   при `failed` — `TorNotReadyError`. Прямого соединения при включённом Tor
 *   нет (V20, fail-closed).
 * - Tauri → plugin-http (CORS bypass)
 * - Browser → globalThis.fetch
 *
 * `matrixFetch` — запросы Matrix/chat: то же, а в приложении Android
 * JSON-API сервера чатов идёт нативным HTTP Capacitor (`request-native.ts`),
 * под Tor — тоже через Tor.
 */

import { checkRoute, withRoute } from '@/helpers/tor/route-lifetime'
import { torRoute } from '@/helpers/tor/tor-gate'
import {
  getTauriFetch,
  inputToUrl,
  isSameOriginUrl,
  torFetch,
  type TorFetchOptions,
} from './request-tor'
import { isNativeMatrixRequest, nativeFetch } from './request-native'

export { getTauriFetch } from './request-tor'

type RoutedOptions = TorFetchOptions & {
  /** Вызывается после ожидания Tor, перед отправкой запроса. */
  onRoute?: (route: 'tor' | 'direct') => void
}

export async function appFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
  torOpts?: RoutedOptions
): Promise<Response> {
  try {
    if (isSameOriginUrl(inputToUrl(input))) {
      torOpts?.onRoute?.('direct')
      return await globalThis.fetch(input, init)
    }
    return await routedRequest(input, init, torOpts, false)
  } catch (error) {
    throw asAbortError(error, init?.signal)
  }
}

/**
 * Обрыв сигналом — ошибка обрыва, как у fetch браузера: причина сигнала
 * (по умолчанию DOMException AbortError). plugin-http Tauri отвечает на
 * обрыв строкой «Request canceled» (из Rust) или Error «Request cancelled»
 * (из JS), и проверки `name === 'AbortError'` его не узнавали: таймаут
 * запроса к ноде выглядел как непонятная ошибка, а таймаут отправки
 * транзакции — как отказ, без проверки, дошла ли она.
 */
function asAbortError(error: unknown, signal?: AbortSignal | null): unknown {
  if (!signal?.aborted || (error instanceof DOMException && 'delivery' in error)) return error
  if (error === signal.reason) {
    return error
  }
  return signal.reason ?? new DOMException('The operation was aborted.', 'AbortError')
}

async function routedRequest(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  torOpts: RoutedOptions | undefined,
  native: boolean
): Promise<Response> {
  const caller =
    init?.signal !== undefined ? init.signal : input instanceof Request ? input.signal : undefined
  return withRoute(caller, async (signal) => {
    checkRoute(signal)
    const route = await torRoute(inputToUrl(input), signal)
    checkRoute(signal)
    torOpts?.onRoute?.(route)
    checkRoute(signal)
    const options = { ...init, signal }
    if (native) return nativeFetch(input, options, route === 'tor')
    // torFetch сам удерживает исходный сигнал до конца чтения потока, в том числе без AbortSignal.any.
    if (route === 'tor') return torFetch(input, init, torOpts)
    const tauriF = await getTauriFetch()
    checkRoute(signal)
    try {
      const response = await (tauriF ?? globalThis.fetch)(input, options)
      checkRoute(signal)
      return response
    } catch (error) {
      throw asAbortError(error, signal)
    }
  })
}

/** Fetch for Matrix/chat: routes через Tor когда включён, plugin-http для cross-origin
 *  (CORS bypass), plain browser fetch для same-origin (Vite dev proxy). На Android —
 *  нативный HTTP мимо CORS WebView, как plugin-http в Tauri; под Tor плагин идёт
 *  через Tor (TorNetwork.java) и так же ждёт его готовности. */
export async function matrixFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
  torOpts?: RoutedOptions
): Promise<Response> {
  if (isNativeMatrixRequest(input, init)) {
    return routedRequest(input, init, torOpts, true)
  }
  return appFetch(input, init, torOpts)
}
