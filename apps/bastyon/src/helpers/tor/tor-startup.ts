import { androidPolicy, confirmDirect, guardWebView, isAndroidTor } from './tor-bridge'
import { readTorChoice, saveTorChoice } from './tor-gate'
import { applyTorMediaPolicy } from './tor-media-policy'

export type RouteProblem = 'storage' | 'window' | 'module'

export function routeProblem(error: unknown): RouteProblem {
  const code = error instanceof Error ? error.message : error
  if (code === 'tor_storage') return 'storage'
  if (code === 'tor_unavailable') return 'module'
  return 'window'
}

/** Пробуем обе записи. При отказе одной вторая сохранит запрет на следующий запуск. */
export async function protectRoute(): Promise<void> {
  const saved = saveTorChoice(true)
  await guardWebView()
  if (!saved) throw new Error('tor_storage')
}

/** До запуска сервисов. Установка и подключение Tor продолжатся после монтирования. */
export async function prepareTorRoute(android: boolean) {
  let available = !android || isAndroidTor()
  try {
    const choice = readTorChoice()
    if (choice === null) throw new Error('tor_storage')
    let enabled = choice
    if (android) {
      // Старый APK без моста. В новых policy доступен и при отсутствии самой библиотеки.
      if (!available) {
        if (enabled) throw new Error('tor_unavailable')
        return { available, enabled, problem: null }
      }
      const policy = await androidPolicy()
      available = policy.available
      if (policy.storageError) throw new Error('tor_storage')
      enabled ||= policy.wanted
    }
    if (!enabled) enabled = !(await confirmDirect())
    if (enabled) {
      if (choice) await guardWebView()
      else await protectRoute()
      if (!available) throw new Error('tor_unavailable')
    }
    return { available, enabled, problem: null }
  } catch (error) {
    // На Android с мостом внешние ресурсы блокирует OfflineWebViewClient.
    if (!android || !isAndroidTor()) applyTorMediaPolicy()
    return { available, enabled: true, problem: routeProblem(error) }
  }
}
