import type { Router } from 'vue-router'
import type { marketActions } from './actions'
import { detectDevice } from '@/mini-apps/actions/host-device-utils'
import { isTauri, isCapacitor } from '@/helpers/common/runtime-environment'
import { createDealWallet } from '@nextgen/barteron/deals'
import { createChatMethods } from '@/mini-apps/actions/host-context-methods/chat'
import { createLocalEvents } from '@nextgen/barteron/contracts'
import { embeddedPublications } from '@/mini-apps/tx/send-legacy-tx'
import { photoUpload } from '@nextgen/pocketnet/network'
import { imageResource, createResourceFetch } from '@nextgen/barteron/resources'
import { browserGeolocation } from '@/mini-apps/actions/host-device-utils'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import type { MarketAccess } from './use-market-access'
import type { BarteronHost } from '@nextgen/barteron/contracts'
import { barteron, bastyonAppLink } from '@nextgen/barteron/identity'
import { appFetch, rpcCall } from '@/helpers/api/request'

import { publicRead } from '@nextgen/pocketnet/network'

/** The active visit owns account access. Each deal transfer requires a fresh confirmation. */
export function createMarketHost(
  signal: AbortSignal,
  explain: () => void,
  access?: MarketAccess,
  router?: Router
) {
  function check() {
    if (signal.aborted) throw new DOMException('Visit ended', 'AbortError')
  }
  const denied = async (): Promise<never> => {
    check()
    explain()
    throw new Error('read_only')
  }
  const owner = () => (!signal.aborted && access?.check('account') ? access.owner : null)
  let ready: ReturnType<typeof marketActions> | undefined
  async function invoke(
    name: Parameters<Awaited<ReturnType<typeof marketActions>>>[0],
    data?: unknown
  ) {
    check()
    if (!access || !router) throw new Error('read_only')
    ready ??= import('./actions').then((m) => m.marketActions(router, access))
    return (await ready)(name, data)
  }
  const chat = createChatMethods(() => {
    check()
    if (!owner() || !access?.check('chat')) throw new Error('permission_denied')
  })
  const { methods, feed, balance, payment } = embeddedPublications(owner, (action) =>
    events.track(action)
  )
  const events = createLocalEvents(feed.actions, owner, signal)
  const wallet = createDealWallet(() => host, owner, payment)
  const host: BarteronHost = {
    async init() {
      return barteron
    },
    inbastyon: () => true,
    on: events.on,
    off: events.off,
    emit() {},
    getroute: ({ route }) => route,
    async rpc<T>(method: string, parameters: unknown[]) {
      check()
      if (method === 'getfromtotransactions' && !owner()) return denied()
      const result = await rpcCall<T>(publicRead(method, parameters, 'catalog'), { signal })
      check()
      return result
    },
    async sign(text) {
      if (text !== 'auth' || !owner()) throw new Error('permission_denied')
      return invoke('sign', { string: 'auth' })
    },
    dealWallet: wallet,
    payment: (data) => (owner() ? wallet.pay(data) : denied()),
    openExternalLink: (url) => invoke('openExternalLink', { url }),
    barteron: methods,
    get: {
      async account() {
        check()
        if (!access?.owner || !access.check('account')) return denied()
        return { address: access.owner }
      },
      appinfo: async () => ({
        application: barteron,
        device: detectDevice(isTauri(), isCapacitor()),
        alttransport: !!access?.tor,
        confirmEachSignature: true,
        videoUpload: !!owner() && !access?.tor,
        directChats: true,
        groupChats: true,
        transactionsApiVersion: 7,
      }),
      applink: (path = '') => bastyonAppLink(path),
      balance,
      action: feed.action,
      actions: events.actions,
      fromToTransactions: denied,
      async geolocation() {
        check()
        if (!access?.check('geolocation')) throw new Error('location:denied')
        const point = await browserGeolocation(signal)
        check()
        if (!access.check('geolocation')) throw new Error('location:denied')
        return point
      },
      imageFromMobileCamera: () => invoke('mobile.camera'),
      videos: (urls, update) => invoke('get.videos', { urls, update }),
    },
    images: {
      upload: photoUpload(
        () => {
          check()
          if (!owner()) throw new Error('permission_denied')
        },
        async (data) => {
          const { uploadImage } = await import('@/services/image-upload-service')
          check()
          return uploadImage(data)
        },
        imageResource
      ),
    },
    manageBastyonImageSrc: safeHttpImageUrl,
    videos: {
      opendialog: () =>
        access?.tor ? Promise.reject(new Error('video_unavailable')) : invoke('videos.opendialog'),
      remove: (data) =>
        access?.tor
          ? Promise.reject(new Error('video_unavailable'))
          : invoke('videos.remove', data),
    },
    chat: {
      getOrCreateRoom: ({ users, parameters }) => chat.chatGetOrCreateRoom(users, parameters),
      openRoom: chat.chatOpenRoom,
      send: ({ roomid, content }) => chat.chatSendMessage(roomid, content),
    },
    helpers: {
      alert: (message) => invoke('alert', { message }),
      complain: (data) => invoke('complain', data),
      share: (data) => invoke('share', data),
      shareOnBastyon: (data) => invoke('shareOnBastyon', data),
      registration: denied,
      userstate: async () => !!owner(),
      opensettings: () => invoke('opensettings'),
    },
    permissions: {
      async check({ permission }) {
        check()
        return (
          (permission === 'account' ||
            permission === 'chat' ||
            permission === 'geolocation' ||
            permission === 'mobilecamera') &&
          !!access?.check(permission)
        )
      },
      async request(permissions) {
        check()
        const permission = permissions[0]
        if (permissions.length === 1 && permission === 'geolocation') {
          if (!(await access?.request(permission))) throw new Error('location:denied')
          return [permission]
        }
        if (
          !access ||
          permissions.length !== 1 ||
          (permission !== 'account' && permission !== 'chat' && permission !== 'mobilecamera')
        )
          return denied()
        if (!(await access.request(permission))) return denied()
        return [permission]
      },
    },
    open: {
      profile: (type, data) => invoke('open.profile', { type, data }),
      wallet: (section) => invoke('open.wallet', { section }),
    },
  }
  return { host, transport: createResourceFetch(appFetch, signal, owner) }
}
