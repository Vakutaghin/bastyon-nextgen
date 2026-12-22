/**
 * Helper action handlers (этап 5.1):
 *
 * - `appinfo` — метаданные хоста для миниаппы (legacy [index.js:808-830](../../../../___original-repos/pocketnet.gui/js/lib/apps/index.js#L808-L830))
 * - `alert` — показать сообщение пользователю
 * - `userstate` — проверить, авторизован ли пользователь
 * - `currency` — курсы PKOIN с прокси (`exchanges/history`), как в старом клиенте
 * - `registration` — открыть форму регистрации
 * - `channel` — открыть профиль пользователя по адресу
 * - `opensettings` — открыть настройки приложения
 * - `geolocation` — получить координаты пользователя
 *
 * Все handler'ы возвращают serializable Payload — они уходят через postMessage
 * прямо в iframe миниаппы.
 */

import { ActionSchemas } from './_schema'
import type { ActionDefinition, ActionMap } from './types'

import type { InstalledApp } from '../types/app'
import { manifestLoader } from '../registry/manifest-loader'

async function sdkApplicationId(app: InstalledApp): Promise<string> {
  if (app.publicId) return app.publicId
  const id = app.manifest.id
  // Старые записи в избранном и истории содержат только хеш регистрации.
  if (app.source === 'remote-session' && /^[a-f0-9]{64}$/i.test(id)) {
    try {
      return (await manifestLoader.load(app.scope)).id
    } catch {
      // Сервис может работать и с недоступным манифестом.
    }
  }
  return id
}

const appinfo: ActionDefinition<unknown, Record<string, unknown>> = {
  schema: ActionSchemas.appinfo,
  rateLimitClass: 'cheap',
  handler: async ({ app, host }) => ({
    // Legacy флаг — наличие PKOIN-функциональности. В nextgen всегда true,
    // нет глобального disable-флага.
    pkoin: true,
    device: host.device,
    version: host.appVersion,
    production: host.isProduction,
    locale: host.getLocale(),
    theme: host.getTheme(),
    margintop: host.getMarginTop(),
    closebutton: { side: 'right', top: 16, width: 34, height: 28 },
    walletOrigin: typeof window !== 'undefined' ? window.location.origin : undefined,
    confirmEachSignature: true,
    application: { ...app.manifest, id: await sdkApplicationId(app) },
    project: host.getProject(),
    directChats: true,
    groupChats: false,
    transactionsApiVersion: host.transactionsApiVersion,
    alttransport: host.isTorActive(),
  }),
}

const alert: ActionDefinition<{ message: string }, void> = {
  schema: ActionSchemas.alert,
  rateLimitClass: 'normal',
  handler: async ({ data, host }) => {
    await host.showAlert(data.message)
  },
}

const userstate: ActionDefinition<unknown, boolean> = {
  schema: ActionSchemas.userstate,
  rateLimitClass: 'cheap',
  handler: async ({ host }) => host.isUserAuthenticated(),
}

const currency: ActionDefinition<unknown, Record<string, unknown>> = {
  schema: ActionSchemas.currency,
  rateLimitClass: 'normal',
  handler: async ({ host, signal }) => host.fetchCurrencyRates(signal),
}

const registration: ActionDefinition<unknown, void> = {
  schema: ActionSchemas.registration,
  rateLimitClass: 'normal',
  handler: async ({ host }) => {
    await host.openRegistration()
  },
}

const channel: ActionDefinition<{ address: string }, void> = {
  schema: ActionSchemas.channel,
  rateLimitClass: 'normal',
  handler: async ({ data, host }) => {
    await host.openProfile(data.address)
  },
}

const opensettings: ActionDefinition<unknown, void> = {
  schema: ActionSchemas.opensettings,
  rateLimitClass: 'normal',
  handler: async ({ host }) => {
    await host.openSettings()
  },
}

const geolocation: ActionDefinition<unknown, { latitude: number; longitude: number }> = {
  schema: ActionSchemas.geolocation,
  permissions: ['geolocation'],
  rateLimitClass: 'normal',
  handler: async ({ host, signal }) => host.getGeolocation(signal),
}

export const HELPER_ACTIONS = {
  appinfo,
  alert,
  userstate,
  currency,
  registration,
  channel,
  opensettings,
  geolocation,
} as const satisfies ActionMap
