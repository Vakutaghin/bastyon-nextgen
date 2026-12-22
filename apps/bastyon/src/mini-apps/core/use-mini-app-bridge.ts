/**
 * Bridge bootstrap для UI-слоя.
 *
 * Поднимает `MiniAppsBridge` с регистром текущих handler'ов (этапы 5.1–5.4):
 * - helpers (appinfo, alert, userstate, currency, registration, channel, opensettings, geolocation)
 * - account (account, sign, zaddress, authFetch)
 * - wallet (balance, fromToTransactions)
 * - rpc (rpc с TTL-кэшем)
 *
 * Дальнейшие этапы (payments / content / chat / media / barteron / psdk) будут
 * добавляться сюда же.
 *
 * Также экспортирует `onIframeLifecycleEvent` — расширяемая шина для UI-слоя,
 * чтобы `mini-app-frame.vue` ловил `loaded`/`changestate` от миниаппы.
 */

import { userPermissions } from './user-permissions'
import { followMarketPermissions } from '../store/permissions-store'
import type { Router } from 'vue-router'
import { miniAppsBridge } from '@/mini-apps/core/bridge'
import { createFetchTunnel } from '@/mini-apps/core/fetch-tunnel'
import { useAppsStore } from '@/mini-apps/store/apps-store'
import { ActionRegistry } from '@/mini-apps/actions/registry'
import { HELPER_ACTIONS } from '@/mini-apps/actions/helpers'
import { ACCOUNT_ACTIONS } from '@/mini-apps/actions/account'
import { WALLET_ACTIONS } from '@/mini-apps/actions/wallet'
import { RPC_ACTIONS } from '@/mini-apps/actions/rpc'
import { PAYMENT_ACTIONS } from '@/mini-apps/actions/payment'
import { CONTENT_ACTIONS } from '@/mini-apps/actions/content'
import { CHAT_ACTIONS } from '@/mini-apps/actions/chat'
import { MEDIA_ACTIONS } from '@/mini-apps/actions/media'
import { PSDK_ACTIONS } from '@/mini-apps/actions/psdk'
import { PERMISSIONS_API_ACTIONS } from '@/mini-apps/actions/permissions-api'
import { BARTERON_ACTIONS } from '@/mini-apps/actions/barteron'
import { createDefaultHostContext } from '@/mini-apps/actions/host-context'
import { setupEventSources } from '@/mini-apps/events/sources'
import { trackAppActions } from '@/mini-apps/tx/app-actions'
import { useAuthStore } from '@/blockchain/store/auth-store'
import type { HostContext } from '@/mini-apps/actions/host-context'
import type { InstalledApp } from '@/mini-apps/types/app'
import { logger } from '@/services/logger'

const log = logger.scope('[mini-apps:ui]')

/** Шина для подписки UI-компонентов на iframe-события (`loaded`, `changestate`, ...). */
export const onIframeLifecycleEvent = new Set<
  (app: InstalledApp, event: string, data: unknown) => void
>()

let startup: Promise<void> | undefined

/**
 * Инициализирует apps-store, создаёт ActionRegistry поверх всех handler'ов,
 * запускает bridge. Идемпотентна — повторные вызовы — no-op.
 */
export function bootMiniApps(router: Router): Promise<void> {
  // Каталог и iframe могут открыться подряд до загрузки локальных приложений.
  return (startup ??= startBridge(router).catch((error) => {
    startup = undefined
    throw error
  }))
}

async function startBridge(router: Router): Promise<void> {
  // До первого await: транзакция с прошлого запуска может подтвердиться, пока
  // грузятся приложения, и приложение не узнало бы об этом.
  let hostRef: HostContext | null = null
  trackAppActions(
    (appId, key, data) => {
      miniAppsBridge.push(appId, key, data)
      // Прежний клиент рассылал баланс при каждой смене действий: после
      // транзакции он изменился. Право `account` у приложения есть — без него
      // транзакцию оно не отправило бы.
      void hostRef
        ?.getUserBalance()
        .then((balance) => miniAppsBridge.push(appId, 'balance', balance))
        .catch(() => {})
    },
    () => useAuthStore().address
  )

  const appsStore = useAppsStore()
  await appsStore.init()

  const host = await createDefaultHostContext({ router })
  hostRef = host

  const registry = new ActionRegistry({
    host,
    resolver: userPermissions,
    actions: {
      ...HELPER_ACTIONS,
      ...ACCOUNT_ACTIONS,
      ...WALLET_ACTIONS,
      ...RPC_ACTIONS,
      ...PAYMENT_ACTIONS,
      ...CONTENT_ACTIONS,
      ...CHAT_ACTIONS,
      ...MEDIA_ACTIONS,
      ...PSDK_ACTIONS,
      ...PERMISSIONS_API_ACTIONS,
      ...BARTERON_ACTIONS,
    },
  })

  // Fetch-tunnel (CODE_AUDIT §9.1) — allowlist хостов из manifest.fetchHosts
  // + per-app rate limit. Без allowlist миниаппа не может ходить fetch'ом.
  const fetchTunnel = createFetchTunnel()

  miniAppsBridge.start({
    resolver: appsStore.originResolver,
    dispatchRpc: async ({ app, action, data, signal }) =>
      registry.execute(action, app, data, signal),
    rpcTimeoutFor: (action) => registry.timeoutFor(action),
    onFetchRequest: (app, req, signal) => fetchTunnel.handle(app, req, signal),
    onIframeEvent: (app, event, data) => {
      for (const fn of onIframeLifecycleEvent) {
        try {
          fn(app, event, data)
        } catch (e) {
          log.warn('iframe-event listener threw', e)
        }
      }
    },
  })

  setupEventSources({ router })
  followMarketPermissions()

  log.debug('bridge ready', appsStore.installedCount, 'apps installed')
}
