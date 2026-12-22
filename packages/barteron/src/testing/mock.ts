import { demoDeals, demoNetworkData, demoTxid, SELLERS } from './mock-data'
import { createMockNetwork, type MockNetwork, type MockWrite } from './mock-network'
import type {
  AppInfo,
  HostAction,
  HostEventName,
  HostEvents,
  BarteronHost,
  Permission,
  RpcOptions,
} from '../contracts'

/** Not a real address: the mock never reaches the network. */
export const MOCK_ADDRESS = 'PMockUser1111111111111111111111111'

export const MOCK_APP_ID = 'barteron.pocketnet.app'

export type MockRpcHandler = (parameters: unknown[]) => unknown

export interface MockOptions {
  /** `null` — nobody is signed in to Bastyon. */
  address?: string | null
  /** Permissions the host already granted. The new Bastyon grants these two to Barteron NextGen. */
  granted?: Permission[]
  /** What `permissions.request` grants. By default, everything asked. */
  grantOnRequest?: boolean
  locale?: string
  /** Without it the mock follows the OS colour scheme, like a host would. */
  theme?: 'light' | 'dark'
  /** RPC fixtures by method name; they win over the network. A method without either rejects. */
  rpc?: Record<string, MockRpcHandler>
  /** In-memory Barteron NextGen network: answers node reads and confirms writes. */
  network?: MockNetwork
  /** Node reads that fail (`timeout`), `times` times, only those whose parameters mention `with`. */
  failRpc?: RpcFailure[]
  /** A slow node: every read answers this many ms later. */
  rpcDelayMs?: number
}

export interface RpcFailure {
  method: string
  with?: string
  times?: number
}

export interface MockCall {
  method: string
  args: unknown[]
}

export interface MockControls {
  /** Every SDK call, in order. */
  readonly calls: MockCall[]
  /** Simulates an event pushed by the host. */
  push<K extends HostEventName>(key: K, data: HostEvents[K]): void
  readonly granted: ReadonlySet<Permission>
  /** The next call of this method fails: an upload error, a closed video window. */
  failNext(method: string): void
  /** The node stops answering: every `rpc` rejects until switched back. */
  setOffline(offline: boolean): void
}

export type MockSdk = BarteronHost & { mock: MockControls }

/**
 * In-memory stand-in for the Bastyon SDK, used when the app runs outside
 * Bastyon (dev, e2e). It answers like bastyon-nextgen does, without network.
 */
export function createMockSdk(options: MockOptions = {}): MockSdk {
  const address = options.address === undefined ? MOCK_ADDRESS : options.address
  const granted = new Set<Permission>(options.granted ?? ['account', 'chat'])
  const grantOnRequest = options.grantOnRequest ?? true
  const rpcFixtures = { ...options.network?.rpc, ...options.rpc }
  const calls: MockCall[] = []
  const listeners = new Map<string, Set<(data: unknown) => void>>()
  let txCounter = 0
  let videoCounter = 0
  const failing = new Set<string>()
  const fails = (method: string): boolean => failing.delete(method)
  const rpcFailures = (options.failRpc ?? []).map((r) => ({ ...r, left: r.times ?? Infinity }))
  const rpcDelayMs = options.rpcDelayMs ?? 0
  let offline = false

  const darkQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null
  const osTheme = () => (darkQuery?.matches ? 'dark' : 'light')

  const record = (method: string, ...args: unknown[]) => {
    calls.push({ method, args })
  }

  const appinfo = (): AppInfo => ({
    device: 'browser',
    version: 'mock',
    directChats: true,
    groupChats: true,
    production: false,
    locale: options.locale ?? navigator.language.split('-')[0],
    theme: { rootid: options.theme ?? osTheme() },
    margintop: '0px',
    application: { id: MOCK_APP_ID, name: 'Barteron NextGen' },
    project: {
      url: 'bastyon.com',
      turl: 'test.pocketnet.app',
      name: 'Bastyon',
      protocol: 'bastyon',
      archivedPeertubeServers: [],
    },
    alttransport: false,
    pkoin: true,
    // Both hosts say 8 (bastyon-nextgen host-context.ts, pocketnet.gui apps/index.js).
    transactionsApiVersion: 8,
  })

  const requireSignedIn = (): string => {
    if (!address) throw new Error('not_authenticated')
    return address
  }

  const requirePermission = (permission: Permission) => {
    if (!granted.has(permission)) throw new Error(`permission:${permission}`)
  }

  /**
   * Writes: with a network, broadcast and a block later; without one, a fake
   * broadcast transaction that never confirms.
   */
  const sendTx = async (method: string, data: unknown): Promise<HostAction> => {
    record(method, data)
    const author = requireSignedIn()
    // `failNext('barteron.offer')`: the node refuses, and the previous Bastyon
    // passes on its code (`appsError(-26)`).
    if (fails(method)) throw new Error('-26')
    if (options.network) {
      const kind = method.replace('barteron.', '') as MockWrite
      return options.network.send(kind, data, author)
    }
    txCounter += 1
    return { transaction: `mocktx${String(txCounter).padStart(58, '0')}`, completed: false }
  }

  const resolved = async (method: string, ...args: unknown[]): Promise<unknown> => {
    record(method, ...args)
    if (fails(method)) throw new Error('mock: action failed')
    return undefined
  }

  const sdk: MockSdk = {
    async init() {
      record('init')
      return { id: MOCK_APP_ID, name: 'Barteron NextGen' }
    },
    inbastyon: () => false,
    on(key, listener) {
      const set = listeners.get(key) ?? new Set()
      set.add(listener as (data: unknown) => void)
      listeners.set(key, set)
    },
    off(key, listener) {
      listeners.get(key)?.delete(listener as (data: unknown) => void)
    },
    emit(type, data) {
      record('emit', type, data)
    },
    getroute: ({ route }) => `/${route}`,
    async rpc<T>(method: string, parameters: unknown[], options: RpcOptions): Promise<T> {
      record('rpc', method, parameters)
      // The previous Bastyon reads `options.cachetime` (js/lib/apps/index.js, action rpc).
      if (!options) throw new TypeError("Cannot read properties of undefined (reading 'cachetime')")
      // What bastyon-nextgen sends when no server answers (helpers/api/reachability.ts).
      if (offline)
        throw Object.assign(new Error(`No Bastyon server answers: ${method}`), {
          name: 'UnreachableError',
        })
      const failure = rpcFailures.find(
        (r) =>
          r.method === method &&
          r.left > 0 &&
          (!r.with || JSON.stringify(parameters).includes(r.with))
      )
      if (failure) {
        failure.left -= 1
        throw new Error('timeout')
      }
      if (rpcDelayMs) await new Promise((r) => setTimeout(r, rpcDelayMs))
      const fixture = rpcFixtures[method]
      if (!fixture) throw new Error(`mock_rpc_missing:${method}`)
      return fixture(parameters) as T
    },
    async sign(text) {
      record('sign', text)
      const signer = requireSignedIn()
      requirePermission('sign')
      // Both hosts sign `<text>/<app id>` and answer with the signature object
      // (pocketnet.gui `app.user.signature`, bastyon-nextgen `ApiSignature`).
      return {
        nonce: `${text}/${MOCK_APP_ID}`,
        signature: 'mocksignature',
        pubkey: 'mockpubkey',
        address: signer,
        v: 1,
      }
    },

    barteron: {
      account: (data) => sendTx('barteron.account', data),
      offer: (data) => sendTx('barteron.offer', data),
      removeOffer: (data) => sendTx('barteron.removeOffer', data),
      comment: (data) => sendTx('barteron.comment', data),
      vote: (data) => sendTx('barteron.vote', data),
    },

    get: {
      async account() {
        record('get.account')
        requirePermission('account')
        return { address: requireSignedIn() }
      },
      async appinfo() {
        record('get.appinfo')
        return appinfo()
      },
      applink: (path = '') =>
        `bastyon://application?id=${MOCK_APP_ID}&p=${encodeURIComponent(path)}`,
      async balance() {
        record('get.balance')
        requireSignedIn()
        // The shape bastyon-nextgen answers with (`actions/wallet.ts`).
        return { available: 842.5, frozen: 0 }
      },
      action: () => resolved('get.action'),
      actions: async () => {
        record('get.actions')
        // bastyon-nextgen: `required_authorization` while signed out.
        requireSignedIn()
        return options.network?.actions() ?? []
      },
      fromToTransactions: async (from, to, opts) => {
        record('get.fromToTransactions', from, to, opts)
        return []
      },
      async geolocation() {
        record('get.geolocation')
        requirePermission('geolocation')
        // Any fixed point will do; this one is Belgrade.
        return { latitude: 44.8125, longitude: 20.4612 }
      },
      imageFromMobileCamera: () => resolved('get.imageFromMobileCamera'),
      videos: async (urls) => {
        record('get.videos', urls)
        // No PeerTube offline. A demo video with «processing» in its link is
        // always being processed (state 2); one from the upload window is
        // processed until its `ready` time, then ready without a playlist.
        // One with «unreachable» is on a PeerTube server that does not answer.
        if (urls.some((url) => url.includes('unreachable'))) throw new Error('timeout')
        return urls.map((url) => {
          const readyAt = Number(url.match(/[?&]ready=(\d+)/)?.[1] ?? 0)
          const state = url.includes('failed')
            ? 7
            : url.includes('processing') || readyAt > Date.now()
              ? 2
              : readyAt
                ? 1
                : 0
          return state
            ? {
                data: {
                  original: {
                    state: { id: state },
                    duration: 42,
                    // A ready video has a playlist; offline it never plays.
                    streamingPlaylists:
                      state === 1 ? [{ playlistUrl: 'https://mock.video/master.m3u8' }] : [],
                  },
                  thumbnail: '',
                },
              }
            : {}
        })
      },
    },

    images: {
      async upload(data) {
        record('images.upload', data)
        requireSignedIn()
        const images = (data as { images?: unknown })?.images
        const list = Array.isArray(images)
          ? images.filter((i): i is string => typeof i === 'string')
          : []
        if (list.length > 10) throw new Error('images:max:10')
        await new Promise((r) => setTimeout(r, 700))
        if (fails('images.upload')) return list.map(() => ({ error: 'mock: upload failed' }))
        // Stored as a small copy: drafts and the mock chain keep it in memory and localStorage.
        const { shrinkPhoto } = await import('../lib/image')
        return Promise.all(
          list.map(async (img) => ({ url: await shrinkPhoto(img, 240, 0.7).catch(() => img) }))
        )
      },
    },
    manageBastyonImageSrc: (src = '') => src,
    videos: {
      async opendialog(data) {
        record('videos.opendialog', data)
        requireSignedIn()
        await new Promise((r) => setTimeout(r, 500))
        // The window was closed without a video.
        if (fails('videos.opendialog')) return null
        videoCounter += 1
        // Processed in 6 seconds, like a short clip.
        return {
          link: `peertube://mock.video/v${videoCounter}?ready=${Date.now() + 6000}`,
          name: 'video.mp4',
        }
      },
      remove: (data) => resolved('videos.remove', data),
    },

    chat: {
      async getOrCreateRoom(request) {
        record('chat.getOrCreateRoom', request)
        requirePermission('chat')
        return { roomid: 'mock-room' }
      },
      openRoom: (roomid) => resolved('chat.openRoom', roomid),
      send: (request) => resolved('chat.send', request),
    },

    // The wallet window: needs `payment`; `failNext('payment')` — the user closed it.
    payment: async (data) => {
      requirePermission('payment')
      if (fails('payment')) {
        record('payment', data)
        // Both hosts reject a closed window with the string `cancel`.
        throw 'cancel'
      }
      return sendTx('payment', data)
    },

    helpers: {
      alert: (message) => resolved('helpers.alert', message),
      complain: (data) => resolved('helpers.complain', data),
      share: (data) => resolved('helpers.share', data),
      shareOnBastyon: (data) => {
        record('helpers.shareOnBastyon', data)
      },
      registration: () => resolved('helpers.registration'),
      userstate: async () => {
        record('helpers.userstate')
        return Boolean(address)
      },
      opensettings: () => resolved('helpers.opensettings'),
    },

    permissions: {
      async check({ permission }) {
        record('permissions.check', permission)
        return granted.has(permission)
      },
      async request(permissions) {
        record('permissions.request', permissions)
        // Both hosts reject a refusal: bastyon-nextgen `permission:denied:<p>`
        // (permissions-api.ts), the previous one `permission:denied:<p>/forbid`.
        const refused = permissions.find((p) => !granted.has(p) && !grantOnRequest)
        if (refused) throw new Error(`permission:denied:${refused}`)
        permissions.forEach((p) => granted.add(p))
        // bastyon-nextgen answers with what was granted.
        return [...permissions]
      },
    },

    open: {
      profile: (type, data) => resolved('open.profile', type, data),
    },

    // bastyon-nextgen takes http(s) only (`SafeUrl`): a `mailto:` is refused.
    openExternalLink: async (url) => {
      record('openExternalLink', url)
      if (!/^https?:\/\//i.test(url)) throw new Error('invalid_params')
      return undefined
    },

    mock: {
      calls,
      granted,
      failNext: (method) => void failing.add(method),
      setOffline: (value) => {
        offline = value
      },
      push(key, data) {
        listeners.get(key)?.forEach((listener) => listener(data))
      },
    },
  }

  options.network?.subscribe((action) => sdk.mock.push('action', action))

  // Like a host that follows the OS: tell the app when the scheme changes.
  if (!options.theme) {
    darkQuery?.addEventListener?.('change', () => sdk.mock.push('theme', { rootid: osTheme() }))
  }

  return sdk
}

/** The mock the app uses in dev: signed in, with demo offers and sellers. */
export function createDemoMockSdk(options: Omit<MockOptions, 'network'> = {}): MockSdk {
  const address = options.address === undefined ? MOCK_ADDRESS : options.address
  const me = address ?? MOCK_ADDRESS
  if (address) seedDemoDeals(address)
  const data = demoNetworkData(me)
  /**
   * e2e and the demo set these before the app starts: a lower Bastyon
   * reputation, a new account the node does not know yet («Аккаунт
   * активируется»), permissions the user turned off and refuses to give.
   */
  const setup =
    typeof window !== 'undefined'
      ? (
          window as {
            __barteronMockSetup?: {
              reputation?: number
              activating?: boolean
              granted?: Permission[]
              refuse?: boolean
              /** Strings a hostile network might send: Илья's name, his tablet's caption and text. */
              texts?: { name?: string; caption?: string; description?: string }
              /** Node reads that fail, see `MockOptions.failRpc`. */
              failRpc?: RpcFailure[]
              /** A slow node, see `MockOptions.rpcDelayMs`. */
              slowRpc?: number
            }
          }
        ).__barteronMockSetup
      : undefined
  if (typeof setup?.reputation === 'number') {
    data.profiles = data.profiles?.map((p) =>
      p.address === me ? { ...p, reputation: setup.reputation } : p
    )
  }
  if (setup?.activating) data.profiles = data.profiles?.filter((p) => p.address !== me)
  const texts = setup?.texts
  if (texts) {
    const tablet = demoTxid('tablet-ilya')
    data.offers = data.offers?.map((tx) =>
      tx.hash === tablet
        ? {
            ...tx,
            p: {
              ...tx.p,
              ...(texts.caption !== undefined ? { s2: texts.caption } : {}),
              ...(texts.description !== undefined ? { s3: texts.description } : {}),
            },
          }
        : tx
    )
    if (texts.name !== undefined) {
      data.profiles = data.profiles?.map((p) =>
        p.address === SELLERS.ilya ? { ...p, name: texts.name! } : p
      )
    }
  }
  return createMockSdk({
    ...(setup?.granted ? { granted: setup.granted } : {}),
    ...(setup?.refuse ? { grantOnRequest: false } : {}),
    ...(setup?.failRpc ? { failRpc: setup.failRpc } : {}),
    ...(setup?.slowRpc ? { rpcDelayMs: setup.slowRpc } : {}),
    ...options,
    // A block every 10 s: a safe deal transfer counts in a minute, not in ten.
    network: createMockNetwork({ ...data, blockMs: 10_000 }),
  })
}

/**
 * The demo deals go into the device list once, the first time the mock
 * starts for this user (stores/deals.ts reads `<address>_deals`). A list
 * already there, even an empty one, stays as it is.
 */
function seedDemoDeals(address: string) {
  try {
    const key = `${address}_deals`
    if (localStorage.getItem(key) === null) {
      localStorage.setItem(key, JSON.stringify(demoDeals(address).deals))
    }
  } catch {
    // No storage: the list starts empty.
  }
}
