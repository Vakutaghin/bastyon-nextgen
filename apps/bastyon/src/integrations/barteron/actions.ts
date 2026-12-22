import type { Router } from 'vue-router'
import type { MarketAccess } from './use-market-access'
import { barteron } from '@nextgen/barteron/identity'
import { useAppsStore } from '@/mini-apps/store/apps-store'
import { canonicalMarket } from '@/mini-apps/store/permissions-store'
import { userPermissions } from '@/mini-apps/core/user-permissions'
import { createDefaultHostContext } from '@/mini-apps/actions/host-context'
import { ActionRegistry } from '@/mini-apps/actions/registry'
import { CONTENT_ACTIONS } from '@/mini-apps/actions/content'
import { MEDIA_ACTIONS } from '@/mini-apps/actions/media'
import { ACCOUNT_ACTIONS } from '@/mini-apps/actions/account'
import { HELPER_ACTIONS } from '@/mini-apps/actions/helpers'

// Only this adapter knows the installed application. Never accept an id or
// a scope from a route, the marketplace package or a remote manifest.
const actions = {
  sign: ACCOUNT_ACTIONS.sign,
  'open.wallet': CONTENT_ACTIONS['open.wallet'],
  'open.profile': CONTENT_ACTIONS['open.profile'],
  'get.videos': CONTENT_ACTIONS['get.videos'],
  'videos.opendialog': MEDIA_ACTIONS['videos.opendialog'],
  'videos.remove': MEDIA_ACTIONS['videos.remove'],
  'mobile.camera': MEDIA_ACTIONS['mobile.camera'],
  share: CONTENT_ACTIONS.share,
  shareOnBastyon: CONTENT_ACTIONS.shareOnBastyon,
  complain: CONTENT_ACTIONS.complain,
  openExternalLink: CONTENT_ACTIONS.openExternalLink,
  opensettings: HELPER_ACTIONS.opensettings,
  alert: HELPER_ACTIONS.alert,
}

export async function marketActions(router: Router, access: MarketAccess) {
  const host = await createDefaultHostContext({ router })
  const registry = new ActionRegistry({
    host,
    actions,
    resolver: userPermissions,
    mode: 'embedded',
  })
  return async (name: keyof typeof actions, data?: unknown) => {
    const app = useAppsStore().byId(barteron.id)
    const { signal, owner } = access
    if (!app || !canonicalMarket(app) || signal.aborted) throw new Error('visit_ended')
    if (
      [
        'sign',
        'open.wallet',
        'videos.opendialog',
        'videos.remove',
        'mobile.camera',
        'complain',
        'shareOnBastyon',
      ].includes(name) &&
      (!owner || !access.check('account') || host.getUserAddress() !== owner)
    )
      throw new Error('permission_denied')
    const result = await registry.execute(name, app, data, signal)
    if (signal.aborted) throw new Error('visit_ended')
    return result
  }
}
