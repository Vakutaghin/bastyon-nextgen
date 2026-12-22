/**
 * Вызов Tor. На компьютере — команды Tauri (src-tauri/src/tor), на Android —
 * плагин Tor (android/…/plugins/tor/TorPlugin.java): те же команды, аргументы,
 * ответы и события, логика Tor одна — крейт src-tauri/crates/bastyon-tor.
 *
 * Отличие одно. На компьютере окно грузит картинки и видео мимо Tor, поэтому
 * под Tor они запрещены (tor-media-policy). На Android всё окно идёт через
 * Tor только после подтверждения прокси WebView (TorNetwork.java).
 */

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

import { applyTorMediaPolicy } from './tor-media-policy'

type AndroidPolicy = { epoch?: number; available: boolean; wanted: boolean; storageError: boolean }

interface TorPlugin {
  policy(): Promise<AndroidPolicy>
  direct(): Promise<void>
  call(options: { command: string; args?: Record<string, unknown> }): Promise<{ value: unknown }>
  guard(): Promise<void>
  addListener(
    eventName: 'event',
    cb: (e: { event: string; payload: unknown }) => void
  ): Promise<PluginListenerHandle>
}

const TorPluginNative = registerPlugin<TorPlugin>('Tor')

export function isAndroidApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
}

/** Наличие моста не гарантирует наличие библиотеки или поддержки прокси. */
export function isAndroidTor(): boolean {
  return isAndroidApp() && Capacitor.isPluginAvailable('Tor')
}

/** Окно должно открыться даже при зависшем нативном вызове. Таймер не разрешает сеть. */
export async function routeDeadline<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('tor_webview')), 8000)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export async function androidPolicy(): Promise<AndroidPolicy> {
  const policy = await routeDeadline(TorPluginNative.policy())
  if (
    typeof policy?.wanted !== 'boolean' ||
    typeof policy.available !== 'boolean' ||
    typeof policy.storageError !== 'boolean'
  )
    throw new Error('tor_storage')
  return policy
}

export async function confirmDirect(): Promise<boolean> {
  if (isAndroidApp()) {
    await routeDeadline(TorPluginNative.direct())
    return true
  }
  // Повторная загрузка окна при работающем Tor. Сохраняем более строгий режим.
  const wanted = await routeDeadline(torInvoke<boolean>('tor_confirm_route', { enabled: false }))
  if (typeof wanted !== 'boolean') throw new Error('tor_storage')
  return !wanted
}

let desktopInvoke: typeof import('@tauri-apps/api/core').invoke | undefined

/** Как `invoke` Tauri: отказ — строка ошибки Rust (`tor_not_ready: …`). */
export async function torInvoke<T>(
  cmd: string,
  args?: Record<string, unknown>,
  signal?: AbortSignal
): Promise<T> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  if (!isAndroidApp()) {
    desktopInvoke ??= (await import('@tauri-apps/api/core')).invoke
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    return desktopInvoke<T>(cmd, args)
  }
  try {
    const { value } = await TorPluginNative.call({ command: cmd, args: args ?? {} })
    return value as T
  } catch (e) {
    throw (e as Error)?.message ?? String(e)
  }
}

const handlers = new Map<string, Set<(payload: unknown) => void>>()
let nativeListener: Promise<PluginListenerHandle> | null = null

/** Как `listen` Tauri; на Android один слушатель плагина на все события. */
export async function torListen<T>(event: string, cb: (payload: T) => void): Promise<() => void> {
  if (!isAndroidApp()) {
    const { listen } = await import('@tauri-apps/api/event')
    let active = false
    const pending = listen<T>(event, (e) => {
      if (active) cb(e.payload)
    })
    try {
      const off = await routeDeadline(pending)
      active = true
      return () => {
        active = false
        off()
      }
    } catch (error) {
      void pending.then((off) => off()).catch(() => {})
      throw error
    }
  }
  const handler = cb as (payload: unknown) => void
  if (!nativeListener) {
    const pending = TorPluginNative.addListener('event', ({ event: name, payload }) => {
      if (nativeListener !== registration) return
      for (const h of handlers.get(name) ?? []) h(payload)
    })
    const registration = routeDeadline(pending).catch((error) => {
      nativeListener = null
      void pending.then((handle) => handle.remove()).catch(() => {})
      throw error
    })
    nativeListener = registration
  }
  await nativeListener
  let set = handlers.get(event)
  if (!set) {
    set = new Set()
    handlers.set(event, set)
  }
  set.add(handler)
  return () => {
    const current = handlers.get(event)
    current?.delete(handler)
    if (current?.size === 0) handlers.delete(event)
  }
}

/**
 * До `tor_start`: ничто из окна не должно успеть уйти мимо Tor (V21). На
 * компьютере — запрет картинок и фреймов, на Android — прокси WebView в
 * никуда, пока Tor не подключится.
 */
export async function guardWebView(): Promise<void> {
  if (isAndroidApp()) {
    if (!isAndroidTor()) throw new Error('tor_unavailable')
    await routeDeadline(TorPluginNative.guard())
  } else {
    applyTorMediaPolicy()
    const confirmed = await routeDeadline(
      torInvoke<boolean>('tor_confirm_route', { enabled: true })
    )
    if (confirmed !== true) throw new Error('tor_storage')
  }
}
