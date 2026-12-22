import { nextTick, onBeforeUnmount, shallowRef, watch } from 'vue'
import { barteron } from '@nextgen/barteron/identity'
import { useTorStore } from '@/stores/tor-store'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { userPermissions } from '@/mini-apps/core/user-permissions'
import { useAppsStore } from '@/mini-apps/store/apps-store'
import { canonicalMarket, usePermissionsStore } from '@/mini-apps/store/permissions-store'

type MarketPermission = 'account' | 'chat' | 'geolocation' | 'mobilecamera'
export interface MarketAccess {
  readonly tor?: boolean
  readonly signal: AbortSignal
  readonly owner: string | null
  check(permission: MarketPermission): boolean
  request(permission: MarketPermission): Promise<boolean>
}

// The SDK receives a capability for this visit, never the auth store.
export function useMarketAccess() {
  const auth = useAuthStore()
  const tor = useTorStore()
  const apps = useAppsStore()
  const permissions = usePermissionsStore()
  const address = () => (auth.isUserAuthenticated ? auth.getUserAddress : null)
  const installed = () => apps.byId(barteron.id)
  const granted = (permission: MarketPermission) => {
    const app = installed()
    return !!app && userPermissions.check(app, permission, 'embedded')
  }
  const access = shallowRef<MarketAccess>()
  let controller: AbortController | undefined
  function reset() {
    controller?.abort()
    permissions.clearSessionGrants(barteron.id)
    access.value = undefined
  }
  watch(
    [
      () => tor.routingMode,
      address,
      () => auth.accountEpoch,
      installed,
      () => granted('account'),
      () => granted('chat'),
    ],
    async (values, previous) => {
      // A chat grant must let the pending purchase continue. Revocation ends it.
      if (
        previous?.length &&
        values[5] &&
        !previous[5] &&
        values.slice(0, 5).every((v, i) => v === previous[i])
      )
        return
      reset()
      if (tor.mediaBypassesTor || (tor.wantsTor && !tor.isReady)) return
      const { signal } = (controller = new AbortController())
      // Let the previous view dispose its Pinia stores and query observers first.
      await nextTick()
      const app = installed()
      if (signal.aborted || !app || !canonicalMarket(app)) return
      const available = (permission: MarketPermission) =>
        !signal.aborted && (permission === 'geolocation' ? !tor.wantsTor : !!address())
      const check = (permission: MarketPermission) => available(permission) && granted(permission)
      access.value = {
        signal,
        tor: tor.wantsTor,
        check,
        owner: check('account') ? address() : null,
        async request(permission) {
          if (!available(permission)) return false
          await userPermissions.request(app, permission, undefined, signal, 'embedded')
          return check(permission)
        },
      }
    },
    { immediate: true, flush: 'sync' }
  )
  onBeforeUnmount(reset)
  return access
}
