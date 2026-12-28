import { readVideo } from '@nextgen/barteron/resources'
import { createDealWallet } from '@nextgen/barteron/deals'
import { createLocalEvents } from '@nextgen/barteron/contracts'
import { exportAction } from '@nextgen/pocketnet/actions/journal'
import { actionFeed, marketMethods, marketBalance } from '@nextgen/pocketnet/actions/publish'
import { requestRpc, rpcData } from '@nextgen/pocketnet/network'
import { proxies } from './rpc'
import { createPhotoUpload } from './photos'
import { resolveImageUrl } from '@nextgen/pocketnet/network'
import { i18n, isJsonObject, useUiStore, showToast } from '@nextgen/barteron/ui'
import { barteron, bastyonAppLink } from '@nextgen/barteron/identity'
import { copyText } from '@nextgen/barteron/clipboard'
import { createWebViewLocation } from './platform/location'
import type { AppInfo, BarteronHost } from '@nextgen/barteron/contracts'
import { createDesktopAuth } from './auth'
import { createGuestRpc } from './rpc'

const unavailable = () => Promise.reject(new Error('standalone_unavailable'))

export function createStandaloneSdk(
  onDialog?: (dialog: ReturnType<typeof createDesktopAuth>) => void
): BarteronHost {
  const mobile = import.meta.env.MODE === 'capacitor'
  const location = mobile ? createWebViewLocation() : null
  const auth = createDesktopAuth()
  onDialog?.(auth)
  const rpc = createGuestRpc()
  const account = async () => {
    if (!auth.address) throw new Error('not_authenticated')
    return { address: auth.address }
  }
  const { id, name, scope } = barteron
  const application = { id, name, scope }
  const owner = () => auth.address ?? null
  const inspect = (txid: string) => rpc('getrawtransaction', [txid, 1])
  const feed = actionFeed(id, owner, inspect)
  const events = createLocalEvents(feed.actions, owner)
  const submit = async (obj: Parameters<typeof auth.publish>[1]) => {
    const address = auth.address
    if (!address) throw new Error('not_authenticated')
    const record = await auth.publish(id, obj, {
      inspect,
      coins: () => rpc('txunspent', [[address], 1, 9999999]),
      async post(request) {
        const server = proxies.find((s) => s.host === rpc.host())!
        return rpcData(await requestRpc(fetch, request, server))
      },
    })
    return events.track(exportAction(record))
  }
  const methods = marketMethods(owner, submit)
  const wallet = createDealWallet(() => host, owner, submit)
  const messenger = () => auth.messenger((addresses) => rpc('getuserprofile', [addresses, '1']))
  const appinfo: AppInfo = {
    directChats: true,
    groupChats: true,
    transactionsApiVersion: 7,
    videoUpload: false,
    application,
    device: mobile ? 'android' : 'application_electron',
    version: __APP_VERSION__,
    locale: navigator.language,
    production: import.meta.env.PROD,
  }

  const host: BarteronHost = {
    localAccount: {
      prompt: auth.prompt,
      completeProfile: auth.completeProfile,
      get pendingName() {
        return auth.pendingName
      },
    },
    init: async () => {
      await auth.restore()
      return application
    },
    inbastyon: () => false,
    on: events.on,
    off: events.off,
    emit: () => {},
    getroute: ({ route }) => route,
    rpc,
    sign: async (text) => auth.sign(text, application.id),
    barteron: methods,
    get: {
      account,
      appinfo: async () => appinfo,
      applink: (path = '') => bastyonAppLink(path),
      balance: () => marketBalance(owner, (address) => rpc('txunspent', [[address], 1, 9999999])),
      action: feed.action,
      actions: events.actions,
      fromToTransactions: unavailable,
      geolocation: location?.read ?? unavailable,
      imageFromMobileCamera: unavailable,
      videos: (urls) => Promise.all(urls.map((url) => readVideo(url))),
    },
    images: { upload: createPhotoUpload(owner, rpc.host) },
    manageBastyonImageSrc: (src) => resolveImageUrl(src) ?? null,
    videos: { opendialog: unavailable, remove: unavailable },
    inbox: {
      sendMedia: async (id, file) => (await messenger()).send(id, file),
      readMedia: async (id, eventId, signal) => (await messenger()).readMedia(id, eventId, signal),
      list: async () => (await messenger()).list(),
      history: async (id, older) => (await messenger()).history(id, older),
      accept: async (id) => (await messenger()).accept(id),
    },
    chat: {
      async getOrCreateRoom({ users, parameters }) {
        if (users.length === 2)
          return {
            roomid: await (
              await messenger()
            ).openGroup(users, parameters?.context, parameters?.reinvite === true),
          }
        if (users.length !== 1 || !users[0]) throw new Error('chat_group_rooms_not_supported')
        return { roomid: await (await messenger()).open(users[0], parameters?.reinvite === true) }
      },
      async openRoom(id) {
        if (!owner()) throw new Error('not_authenticated')
        useUiStore().inbox = id
      },
      async send({ roomid, content }) {
        const text = typeof content === 'string' ? content : (content as { body?: unknown })?.body
        if (typeof text !== 'string') throw new Error('chat_empty_content')
        return (await messenger()).send(roomid, text)
      },
    },
    dealWallet: wallet,
    payment: (data) => (owner() ? wallet.pay(data) : unavailable()),
    helpers: {
      alert: async (message) => window.alert(message),
      complain: async (data) => {
        if (
          !isJsonObject(data) ||
          typeof data.entityTxid !== 'string' ||
          !/^[a-z0-9]{1,128}$/i.test(data.entityTxid)
        )
          throw new Error('invalid_entity')
        useUiStore().openDialog('support')
        useUiStore().reportId = data.entityTxid
      },
      share: async (data) => {
        if (!isJsonObject(data) || typeof data.path !== 'string') throw new Error('missing_path')
        const url = bastyonAppLink(data.path)
        if (mobile) {
          const { Share } = await import('@capacitor/share')
          try {
            return await Share.share({ url })
          } catch (error) {
            // Capacitor rejects the promise when the user dismisses the chooser.
            if (error instanceof Error && error.message === 'Share canceled') return
            throw error
          }
        }
        if (!(await copyText(url))) throw new Error('clipboard_unavailable')
        showToast(i18n.global.t('item.linkCopied'))
      },
      registration: auth.prompt,
      userstate: async () => !!owner(),
      opensettings: mobile
        ? async () => {
            const { registerPlugin } = await import('@capacitor/core')
            return registerPlugin<{ open(): Promise<void> }>('AppSettings').open()
          }
        : unavailable,
    },
    permissions: {
      check: async ({ permission }) =>
        permission === 'account' ||
        permission === 'externallink' ||
        (permission === 'geolocation' && !!location?.ready()) ||
        ((permission === 'chat' || permission === 'sign') && !!auth.address),
      request: (permissions) =>
        location && permissions.length === 1 && permissions[0] === 'geolocation'
          ? location.request()
          : unavailable(),
    },
    open: {},
    openExternalLink: async (url) => {
      if (mobile) {
        const link = new URL(url)
        if (!['https:', 'mailto:'].includes(link.protocol) || link.hostname === 'localhost') {
          throw new Error('unsupported_url')
        }
        // Capacitor routes external navigation to the Android intent handler.
        window.location.assign(link.href)
        return
      }
      const { openUrl } = await import('@tauri-apps/plugin-opener')
      return openUrl(url)
    },
  }
  return host
}
