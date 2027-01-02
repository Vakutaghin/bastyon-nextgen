/**
 * Как приложение сейчас ходит в сеть — для строки в настройках. Отдельный
 * модуль без зависимостей: его пишут и выбор маршрута, и выбор нод.
 */

import { reactive } from 'vue'

/** Настройка: «Авто», «Прокси», «Ноды напрямую». */
export type ConnectionMode = 'auto' | 'proxy' | 'direct'

/** Чем идут запросы прямо сейчас. */
export type ConnectionRoute = 'proxy' | 'direct'

export type RouteReason = 'proxySlow' | 'proxyFailed' | 'recovered' | 'unreachable'

export const connectionState = reactive({
  matrixLogin: null as null | number | 'network',
  matrixMedia: null as null | number | 'network',
  wss: 'closed' as 'closed' | 'connecting' | 'open' | 'subscribing' | 'registered',
  mode: 'auto' as ConnectionMode,
  /** null — ещё не выбран (первый запрос не уходил). */
  route: null as ConnectionRoute | null,
  /** Ноды, готовые отвечать напрямую. */
  nodes: 0,
  reason: null as RouteReason | null,
  probes: 0,
  answered: 0,
  firstMs: null as number | null,
  /** Нода, к которой идут запросы, `IP`. */
  node: null as string | null,
  /** Идёт выбор нод. */
  selecting: false,
  /** Последний выбор не нашёл ни одной ноды. */
  selectFailed: false,
})

// Отмена ожидающих чтений при смене сети или режима, отдельно от жизни Tor.
let reads = new AbortController()
export const readSignal = () => reads.signal
export function invalidateReads() {
  connectionState.matrixLogin = null
  connectionState.matrixMedia = null
  const previous = reads
  reads = new AbortController()
  previous.abort()
}
