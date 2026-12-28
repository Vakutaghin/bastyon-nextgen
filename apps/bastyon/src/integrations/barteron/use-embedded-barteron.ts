import { onAppForeground } from '@/helpers/common/app-foreground'
import { useQueryClient } from '@tanstack/vue-query'
import { formGuardKey } from '@/features/mini-apps/use-mini-app-shell'
import { preventReloadWhile } from '@/features/navigation/reload-guard'
import { inject, provide, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { draftGuardKey, useEmbeddedSession, useMarketNavigation } from '@nextgen/barteron/embedded'
import { barteron } from '@nextgen/barteron/identity'
import { useTheme } from '@/composables/use-theme'
import { prefix, marketPath } from './navigation'
import type { MarketAccess } from './use-market-access'
import { createMarketHost } from './host'

export function useEmbeddedBarteron(root: HTMLElement, access: MarketAccess, loaded: () => void) {
  const client = useQueryClient()
  const resume = onAppForeground(() => {
    if (!access.signal.aborted)
      void client.refetchQueries(
        { queryKey: ['barteron'], type: 'active', stale: true },
        { cancelRefetch: false }
      )
  })
  onBeforeUnmount(resume)
  const route = useRoute()
  const router = useRouter()
  const { locale, t } = useI18n()
  const { isDark } = useTheme()
  const guard = inject(formGuardKey)!
  provide(draftGuardKey, guard)
  preventReloadWhile(() => !!guard.value?.dirty())
  const ready = ref(false)
  const readOnly = ref(false)
  const { host, transport } = createMarketHost(
    access.signal,
    () => {
      readOnly.value = true
    },
    access,
    router
  )
  const start = useEmbeddedSession(
    root,
    host,
    transport,
    () => locale.value,
    () => (isDark.value ? 'dark' : 'light'),
    barteron.manifestVersion,
    access.owner
  )
  const resolve = useMarketNavigation(router, prefix, !!access.owner)
  const started = start()
  const positions = new Map<number, number>()
  let previous: number | undefined
  let observer: ResizeObserver | undefined
  onBeforeUnmount(() => {
    observer?.disconnect()
  })
  watch(
    () => route.fullPath,
    async (path, old, onCleanup) => {
      let active = true
      onCleanup(() => {
        active = false
        observer?.disconnect()
      })
      if (route.params.appId !== barteron.id) return
      const position = window.history.state?.position
      // Replacing an offer keeps its history position, but the next offer starts at the top.
      const samePage = old?.split(/[?#]/)[0] === path.split(/[?#]/)[0]
      if (previous === position && !samePage) positions.delete(position)
      else if (previous !== undefined) positions.set(previous, root.scrollTop)
      previous = position
      await started
      if (!active) return
      const allowed = await resolve(marketPath(path), () => active)
      if (!active) return
      readOnly.value = !allowed
      ready.value = true
      loaded()
      await nextTick()
      if (!active || (samePage && !positions.has(position))) return
      root.focus({ preventScroll: true })
      const top = positions.get(position) ?? 0
      root.scrollTop = top
      if (top && root.scrollTop < top && root.firstElementChild) {
        observer = new ResizeObserver(() => {
          if (!active) return
          root.scrollTop = top
          if (root.scrollTop >= top) observer?.disconnect()
        })
        observer.observe(root.firstElementChild)
      }
    },
    { immediate: true }
  )
  function home() {
    if (route.path === prefix) readOnly.value = false
    else void router.replace(prefix)
  }
  return { ready, readOnly, home, t }
}
