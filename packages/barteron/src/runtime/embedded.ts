import { getActivePinia } from 'pinia'
import { onUnmounted, provide, watch } from 'vue'
import { hashKey, useQueryClient } from '@tanstack/vue-query'
import type { BarteronHost } from '../contracts'
import { i18n, resolveLocale, setLocale } from '../i18n'
import { clearAddressSearches } from '../api/geo'
import { clearVisitStorage, network } from '../lib/storage'
import { disposeMarketStores } from '../stores/market-store'
import { useLocaleStore } from '../stores/locale'
import { installTxRefresh } from '../api/queries'
import { useTxStore } from '../stores/tx'
import { useSessionStore } from '../stores/session'
import { dismissAll } from '../ui/toast'
import { embedded, rootKey } from './context'
import { versionKey } from './version'
import '../styles/index.css'

export { draftGuardKey } from './context'
export { default as Marketplace } from './BarteronMarketplace.vue'
export { useMarketNavigation } from '../router/embedded'

export function useEmbeddedSession(
  root: HTMLElement,
  host: BarteronHost,
  transport: typeof fetch,
  locale: () => string,
  theme: () => string,
  version: string,
  owner: string | null
) {
  const pinia = getActivePinia()!
  const client = useQueryClient()
  const queryKey = ['barteron']
  client.setQueryDefaults(queryKey, {
    queryKeyHashFn: (key: readonly unknown[]) => hashKey([network, owner ?? 'guest', ...key]),
    staleTime: 30_000,
    gcTime: 600_000,
    retry: 1,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  })
  embedded.fetch = transport
  provide(rootKey, root)
  provide(versionKey, version)
  const session = useSessionStore(pinia)
  const tx = useTxStore(pinia)
  const stop = installTxRefresh(client, tx, () => session.address)
  let active = true
  onUnmounted(() => {
    active = false
    stop()
    void client.cancelQueries({ queryKey })
    client.removeQueries({ queryKey })
    disposeMarketStores(pinia)
    dismissAll()
    clearVisitStorage()
    clearAddressSearches()
    // Never let an already queued read fall back to direct window.fetch after exit.
    embedded.fetch = async () => {
      throw new DOMException('Visit ended', 'AbortError')
    }
  })
  watch(
    theme,
    (value) => {
      session.hostTheme = value
      root.dataset.theme = value
    },
    { immediate: true }
  )
  watch(locale, (value) => {
    session.hostLocale = value
  })
  watch(
    i18n.global.locale,
    (lang) => {
      root.lang = lang
    },
    { immediate: true }
  )
  return async () => {
    await setLocale(resolveLocale(locale()))
    if (!active) return
    if (!i18n.global.availableLocales.includes(resolveLocale(locale())))
      throw new Error('locale_unavailable')
    await session.start(async () => ({
      status: 'ready',
      mode: 'embedded',
      sdk: host,
      appinfo: {
        locale: locale(),
        theme: { rootid: theme() },
        ...(await host.get.appinfo()),
      },
    }))
    if (active) {
      useLocaleStore(pinia)
      host.on(
        'balance',
        () => void client.invalidateQueries({ queryKey: ['barteron', 'bastyon', 'balance'] })
      )
      void tx.start()
    }
  }
}
