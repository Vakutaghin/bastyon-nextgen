/**
 * Режим маршрутизации сетевых запросов при включённом Tor (V20, fail-closed).
 *
 * Раньше `shouldTorify = enabled && status === 'ready'`: пока Tor ставился или
 * бутстрапился (10–60 с на каждом старте) и после `failed`, все запросы —
 * RPC с подписью, WS с адресом, Matrix — уходили напрямую. Теперь при
 * включённом Tor есть только три исхода: через Tor, ожидание готовности или
 * ошибка `TorNotReadyError`. Прямого соединения нет.
 */

import { watch } from 'vue'

import type { TorStatus } from '@/stores/tor-store'
import { isAndroidApp } from './tor-bridge'

export type TorRoutingMode = 'direct' | 'tor' | 'wait' | 'failed'

export class TorNotReadyError extends Error {
  override readonly name = 'TorNotReadyError'
  constructor(
    readonly reason: TorStatus | 'timeout',
    message?: string
  ) {
    super(message ?? `Tor is enabled but not ready (${reason})`)
  }
}

export function isTorNotReadyError(e: unknown): e is TorNotReadyError {
  return (
    e instanceof TorNotReadyError || (e as { name?: string } | null)?.name === 'TorNotReadyError'
  )
}

export interface TorGateState {
  available: boolean
  enabled: boolean
  status: TorStatus
  routePending?: boolean
}

/** Флаг «Tor включён» в localStorage (его пишет tor-store). */
export const TOR_ENABLED_KEY = 'tor:enabled'

/** null означает ошибку чтения. Отсутствующая запись допустима на чистом профиле. */
export function readTorChoice(): boolean | null {
  try {
    const raw = window.localStorage.getItem(TOR_ENABLED_KEY)
    if (raw === null || raw === '0' || raw === 'false') return false
    if (raw === '1' || raw === 'true') return true
    return null
  } catch {
    return null
  }
}

export function saveTorChoice(enabled: boolean): boolean {
  try {
    window.localStorage.setItem(TOR_ENABLED_KEY, enabled ? '1' : '0')
    return readTorChoice() === enabled
  } catch {
    return false
  }
}

export function routeUnknownWithoutStore(): boolean {
  if (typeof window === 'undefined') return false
  // Без Pinia нельзя сверить выбор с нативным хранилищем.
  if (isAndroidApp()) return true
  const app =
    '__TAURI_INTERNALS__' in window || '__TAURI__' in window || '__TAURI_METADATA__' in window
  return app
}

/** Чистое правило — геттер стора и тесты. */
export function routingModeOf(s: TorGateState): TorRoutingMode {
  if (s.routePending) return 'wait'
  if (!s.enabled) return 'direct'
  if (!s.available) return 'failed'
  if (s.status === 'ready') return 'tor'
  if (s.status === 'failed') return 'failed'
  // 'off' с enabled=true — hydrate ещё не дошёл до tor_start; installing /
  // starting / bootstrapping — ждём.
  return 'wait'
}

/** Сколько ждём готовности Tor, прежде чем отдать ошибку (установка + бутстрап). */
export const TOR_WAIT_TIMEOUT_MS = 120_000

async function getStore() {
  const { useTorStore } = await import('@/stores/tor-store')
  return useTorStore()
}

export async function torRoutingMode(): Promise<TorRoutingMode> {
  try {
    return (await getStore()).routingMode
  } catch {
    // Нет pinia (тесты, воркеры) — Tor-стора нет. Но если Tor включён, мимо
    // него не идём: запрос получит ошибку, а не прямое соединение.
    return routeUnknownWithoutStore() ? 'failed' : 'direct'
  }
}

/**
 * Ждёт выхода из `wait`. Резолвится итоговым режимом (`tor`, `direct` — если
 * Tor выключили, `failed`); при abort — `AbortError`, при таймауте —
 * `TorNotReadyError('timeout')`.
 */
export async function waitForTorRouting(
  opts: { signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<TorRoutingMode> {
  const store = await getStore()
  if (store.routingMode !== 'wait') return store.routingMode

  return new Promise<TorRoutingMode>((resolve, reject) => {
    const timeoutMs = opts.timeoutMs ?? TOR_WAIT_TIMEOUT_MS
    const deadline = Date.now() + 300_000
    let stopWatch: () => void = () => {}
    let timer: ReturnType<typeof setTimeout> | null = null

    const cleanup = () => {
      stopWatch()
      if (timer) clearTimeout(timer)
      opts.signal?.removeEventListener('abort', onAbort)
    }
    const onAbort = () => {
      cleanup()
      reject(new DOMException('Aborted', 'AbortError'))
    }

    if (opts.signal?.aborted) {
      onAbort()
      return
    }
    opts.signal?.addEventListener('abort', onAbort)
    const arm = (ms: number) => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        cleanup()
        reject(new TorNotReadyError('timeout'))
      }, ms)
    }
    arm(timeoutMs)
    stopWatch = watch(
      [() => store.routingMode, () => store.bootstrapPct],
      ([mode, progress], [, previous]) => {
        if (mode === 'wait') {
          // An explicit caller deadline never moves. A progressing bootstrap may
          // outlive the initial window, but never hold a default waiter indefinitely.
          if (opts.timeoutMs === undefined && progress > previous && Date.now() < deadline)
            arm(Math.min(timeoutMs, deadline - Date.now()))
          return
        }
        cleanup()
        resolve(mode)
      },
      { flush: 'sync' }
    )
  })
}

/**
 * Куда идёт запрос: `tor` или `direct`. Пока Tor ставится или бутстрапится —
 * ждёт; Tor не смог или его выключили, пока ждали, — `TorNotReadyError`.
 */
export async function torRoute(
  _url: string,
  signal?: AbortSignal | null
): Promise<'tor' | 'direct'> {
  let mode = await torRoutingMode()
  if (mode === 'wait') {
    // Установка/бутстрап: запрос ждёт готовности, а не уходит напрямую.
    // Abort-сигнал вызывающего (таймаут RPC) прерывает ожидание.
    mode = await waitForTorRouting({ signal: signal ?? undefined })
    // Tor выключили, пока запрос ждал: собранный для Tor запрос (с подписью,
    // с токеном) напрямую не отправляем.
    if (mode === 'direct') {
      throw new TorNotReadyError('off', 'Tor was turned off. Direct request blocked')
    }
  }
  if (mode === 'failed') {
    throw new TorNotReadyError('failed', 'Tor is enabled but failed. Direct request blocked')
  }
  return mode === 'tor' ? 'tor' : 'direct'
}
