// Узел IPFS прямо в браузере (Helia) — в вебе, в приложении на телефоне и на
// компьютере без модуля IPFS. Содержимое качается у других узлов сети без
// шлюзов: по WebRTC, WebSocket с TLS и у узлов с HTTPS-адресом. Каждый блок
// проверяет и Helia, и ipfs-verify.ts.
//
// Узел один на вкладку: создаётся при первой ссылке и останавливается, когда
// несколько минут не нужен. Входящих соединений не принимает: раздавать из
// браузера нечего, а открытый узел подсказывал бы другим, что здесь скачивали.
//
// Модуль тяжёлый (~400 КБ gzip): грузить только динамическим import(). Под Tor
// его не грузят вовсе: узлы сети видят настоящий IP.
import { routeSignal } from '@/helpers/tor/route-lifetime'
import { discoverLan, lanGater } from './ipfs-lan'
import { requireIpfsRoute } from './ipfs-route'
import { createHelia, type Helia } from 'helia'
import {
  dnsLink,
  type DNSLink,
  type DNSLinkIPFSResult,
  type DNSLinkIPNSResult,
} from '@helia/dnslink'
import {
  ipnsResolver,
  multihashFromIPNSRoutingKey,
  type IPNSResolver,
  type IPNSRouting,
} from '@helia/ipns'
import { base32 } from 'multiformats/bases/base32'
import { base36 } from 'multiformats/bases/base36'
import { base58btc } from 'multiformats/bases/base58'
import { CID } from 'multiformats/cid'
import * as Digest from 'multiformats/hashes/digest'
import type { MultihashDigest } from 'multiformats/hashes/interface'
import type { IpfsTarget } from './ipfs-link'
import { DELEGATED_ROUTERS } from './ipfs-network'
import {
  NameError,
  NodeUnavailableError,
  TransportError,
  VerifyError,
  isAbortError,
} from './ipfs-errors'
import { compatKeychain } from './ipns-keys'
import { getRecordBytes, recordValidity } from './ipns-names'
import {
  listDirectory,
  openEntity,
  parseCid,
  pathSegments,
  statEntry,
  verifyBlock,
  type BlockSource,
  type Entity,
} from './ipfs-verify'

export { listDirectory, statEntry }
export type { DirEntry, DirListing, Entity, EntryStat } from './ipfs-verify'

/** Узел без дела столько времени останавливается: держать десятки соединений незачем. */
const IDLE_STOP_MS = 5 * 60_000
/** Столько ждём, чтобы пришёл хоть один блок; дольше — «в сети не нашлось». */
const STALL_TIMEOUT_MS = 60_000
/** Скачанное Helia складывает в хранилище; в памяти держим только последние блоки. */
const RECENT_BLOCKS_BYTES = 32 * 1024 * 1024
/** Сколько блоков одной ссылки качается одновременно. */
const MAX_AHEAD = 16
/**
 * Блок не пришёл за это время через сессию — параллельно просим его без
 * сессии, с новым поиском источников, и повторяем, пока ждём.
 */
const RESCUE_AFTER_MS = 6_000
const RESCUE_RETRY_MS = 10_000
// Kubo объявляет свежий CID в фоне. Первый поиск может начаться до объявления.
const ROOT_RETRY_MS = 20_000
/** codec libp2p-key: так в CID записан ключ имени IPNS. */
const LIBP2P_KEY = 0x72

type Store = NonNullable<NonNullable<Parameters<typeof createHelia>[0]>['blockstore']>
type BlockBytes = Uint8Array | Iterable<Uint8Array> | AsyncIterable<Uint8Array>

async function concat(bytes: BlockBytes): Promise<Uint8Array> {
  if (bytes instanceof Uint8Array) return bytes
  const parts: Uint8Array[] = []
  for await (const part of bytes) parts.push(part)
  if (parts.length === 1) return parts[0] as Uint8Array
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const p of parts) {
    out.set(p, offset)
    offset += p.length
  }
  return out
}

function notFound(): Error {
  const e = new Error('block not in the store')
  e.name = 'NotFoundError'
  return e
}

/**
 * Хранилище блоков с потолком: самые старые уходят первыми. Без потолка файл
 * на гигабайт занял бы гигабайт памяти вкладки — блоки нужны обходу один раз.
 */
class RecentBlocks {
  private readonly blocks = new Map<string, { cid: CID; bytes: Uint8Array }>()
  private total = 0

  constructor(private readonly maxBytes: number) {}

  private key(cid: CID): string {
    return base32.encode(cid.multihash.bytes)
  }

  has(cid: CID): boolean {
    return this.blocks.has(this.key(cid))
  }

  async put(cid: CID, bytes: BlockBytes): Promise<CID> {
    const block = await concat(bytes)
    const key = this.key(cid)
    if (this.blocks.has(key) || block.length > this.maxBytes) return cid
    this.blocks.set(key, { cid, bytes: block })
    this.total += block.length
    for (const [old, entry] of this.blocks) {
      if (this.total <= this.maxBytes) break
      this.blocks.delete(old)
      this.total -= entry.bytes.length
    }
    return cid
  }

  async *get(cid: CID): AsyncGenerator<Uint8Array> {
    const entry = this.blocks.get(this.key(cid))
    if (!entry) throw notFound()
    yield entry.bytes
  }

  async delete(cid: CID): Promise<void> {
    const key = this.key(cid)
    const entry = this.blocks.get(key)
    if (!entry) return
    this.blocks.delete(key)
    this.total -= entry.bytes.length
  }

  async *putMany(
    source:
      | Iterable<{ cid: CID; bytes: BlockBytes }>
      | AsyncIterable<{ cid: CID; bytes: BlockBytes }>
  ): AsyncGenerator<CID> {
    for await (const { cid, bytes } of source) yield await this.put(cid, bytes)
  }

  async *getMany(cids: Iterable<CID> | AsyncIterable<CID>) {
    for await (const cid of cids) yield { cid, bytes: this.get(cid) }
  }

  async *deleteMany(cids: Iterable<CID> | AsyncIterable<CID>): AsyncGenerator<CID> {
    for await (const cid of cids) {
      await this.delete(cid)
      yield cid
    }
  }

  async *getAll() {
    for (const { cid, bytes } of [...this.blocks.values()]) {
      yield {
        cid,
        bytes: (async function* () {
          yield bytes
        })(),
      }
    }
  }
}

interface Node {
  helia: Helia
  ipns: IPNSResolver
  dnslink: DNSLink
}

let node: Promise<Node> | null = null
let idleTimer: ReturnType<typeof setTimeout> | undefined

/** Узел нужен: откладывает остановку. */
function touch(): void {
  clearTimeout(idleTimer)
  idleTimer = setTimeout(() => void stopNode(), IDLE_STOP_MS)
}

/** Остановить узел: закрыть соединения. Следующая ссылка запустит его заново. */
export async function stopNode(): Promise<void> {
  clearTimeout(idleTimer)
  const current = node
  node = null
  if (!current) return
  try {
    await (await current).helia.stop()
  } catch {
    // Не запустился или уже остановлен.
  }
}

function getNode(): Promise<Node> {
  touch()
  if (node) return node
  const current = startNode().catch((e: unknown) => {
    if (node === current) node = null
    throw e
  })
  node = current
  return current
}

async function startNode(): Promise<Node> {
  try {
    const route = routeSignal()
    const helia = await createHelia({
      blockstore: new RecentBlocks(RECENT_BLOCKS_BYTES) as unknown as Store,
      // Запасные шлюзы Helia по умолчанию — trustless-gateway.link и 4everland:
      // первый не отвечает, второй уводит на поддомен. Блоки — только от узлов.
      http: { delegatedRouters: [...DELEGATED_ROUTERS], recursiveGateways: [] },
      libp2p: { addresses: { listen: [] }, connectionGater: lanGater() },
    })
    // createHelia узел не запускает, а без запуска нет и libp2p.
    requireIpfsRoute(route)
    await helia.start()
    // Подпись имени проверяет noble, а не WebCrypto: см. ipns-keys.ts.
    const ipns = ipnsResolver(
      {
        datastore: helia.datastore,
        routing: helia.routing,
        logger: helia.logger,
        keychain: compatKeychain(helia.keychain),
      },
      { routers: [freshIpnsRouting] }
    )
    return { helia, ipns, dnslink: dnsLink(helia) }
  } catch (e) {
    if (isAbortError(e)) throw e
    throw new NodeUnavailableError(e instanceof Error ? e.message : String(e))
  }
}

/**
 * Запись имени из delegated routing мимо кэша CDN: из кэша браузер может
 * получить ответ без CORS (см. recordUrl в ipns-names.ts). Резолвер спрашивает
 * все роутеры сразу и берёт лучшую запись — этот запрос просто ещё один.
 */
const freshIpnsRouting: IPNSRouting = {
  async put() {
    // Свои имена публикует ipns-names.ts.
  },
  async get(routingKey, options) {
    const name = CID.createV1(LIBP2P_KEY, multihashFromIPNSRoutingKey(routingKey))
    const bytes = await getRecordBytes(name.toString(base36), options?.signal)
    if (!bytes) throw new Error('no IPNS record in delegated routing')
    return bytes
  },
}

function abortError(signal: AbortSignal): unknown {
  if (signal.reason instanceof Error && signal.reason.name === 'AbortError') return signal.reason
  return new DOMException('The operation was aborted.', 'AbortError')
}

type BlockStore = Pick<Helia['blockstore'], 'get'>

/**
 * Блоки одной ссылки. Сначала из сессии Helia: узлы, у которых нашёлся
 * корень, первыми спрашиваются и про остальные блоки — так быстрее всего.
 *
 * Но сессия выкидывает источник, чей запрос отменили, — даже когда отменили
 * потому, что блок раньше прислал другой. Так из сессии пропадают HTTP-узлы,
 * которые раздают, например, Википедию, и обратно она их не берёт: следующий
 * блок не приходил вовсе (проверено 21.10.2026). Поэтому блок, который не
 * пришёл за несколько секунд, параллельно просится без сессии — с новым
 * поиском источников именно этого блока, — а для следующих блоков сессия
 * создаётся заново.
 *
 * Если ни один блок не приходит минуту — «в сети не нашлось»: ждать дальше
 * бессмысленно, а окно висело бы.
 */
class SessionBlocks implements BlockSource {
  private readonly route = routeSignal()
  private session: BlockStore
  private sessionBorn = Date.now()
  private readonly ahead = new Map<string, Promise<Uint8Array>>()
  private lastProgress = Date.now()
  private local: Promise<BlockStore[]>
  private nextLanSearch = 0
  private foundLan = false
  private readonly providers = new Set<string>()
  private nearby = lanGater() ? 0 : undefined

  private readonly onProgress = (event: { type: string; detail?: unknown }) => {
    if (!this.report || this.signal.aborted || this.route.aborted) return
    const info = event.detail as { provider?: { id?: unknown }; url?: string } | undefined
    const id =
      event.type === 'bitswap:found-provider'
        ? info?.provider?.id
        : event.type === 'trustless-gateway:found-provider'
          ? info?.url
          : null
    if (!id || this.providers.has(String(id))) return
    this.providers.add(String(id))
    this.report({ nearby: this.nearby, providers: this.providers.size })
  }

  constructor(
    private readonly helia: Helia,
    private readonly root: CID,
    private readonly signal: AbortSignal,
    private readonly report?: OpenOptions['onSources']
  ) {
    this.session = helia.blockstore.createSession(root, { signal, onProgress: this.onProgress })
    // Never wait for multicast before starting the normal IPFS lookup.
    this.local = this.findLocal()
  }

  private findLocal(): Promise<BlockStore[]> {
    const { signal, helia, root } = this
    return discoverLan(signal, this.route)
      .then((addresses) => {
        requireIpfsRoute(signal)
        requireIpfsRoute(this.route)
        if (addresses.length) this.foundLan = true
        if (this.nearby !== undefined) this.nearby = addresses.length
        this.report?.({ nearby: this.nearby, providers: this.providers.size })
        return addresses.map((peer) =>
          helia.blockstore.createSession(root, {
            signal,
            onProgress: this.onProgress,
            providers: [peer],
            minProviders: 1,
            maxProviders: 1,
          })
        )
      })
      .catch(() => [])
  }

  get(cid: CID): Promise<Uint8Array> {
    const key = cid.toString()
    const ahead = this.ahead.get(key)
    if (!ahead) return this.fetch(cid)
    this.ahead.delete(key)
    return ahead
  }

  prefetch(cids: readonly CID[]): void {
    for (const cid of cids) {
      if (this.ahead.size >= MAX_AHEAD) return
      const key = cid.toString()
      if (this.ahead.has(key)) continue
      const pending = this.fetch(cid)
      // Ошибку получит тот, кто попросит блок; брошенный запрос — не ошибка.
      pending.catch(() => {})
      this.ahead.set(key, pending)
    }
  }

  /** Новая сессия — не чаще, чем раз в RESCUE_AFTER_MS: выкинутые источники снова в деле. */
  private renewSession(): void {
    if (Date.now() - this.sessionBorn < RESCUE_AFTER_MS) return
    this.session = this.helia.blockstore.createSession(this.root, {
      signal: this.signal,
      onProgress: this.onProgress,
    })
    this.sessionBorn = Date.now()
  }

  // A lost WebRTC connection can outlive the 30 s dial grant. Re-discover
  // the exact endpoints and certificates. All pending blocks share one scan.
  private renewLocal(): Promise<BlockStore[]> {
    if (Date.now() >= this.nextLanSearch) {
      this.nextLanSearch = Date.now() + RESCUE_RETRY_MS
      this.local = this.findLocal()
    }
    return this.local
  }

  private async fetch(cid: CID): Promise<Uint8Array> {
    if (this.signal.aborted) throw abortError(this.signal)
    requireIpfsRoute(this.route)
    const controllers: AbortController[] = []
    const attempt = (store: BlockStore): Promise<Uint8Array> => {
      const controller = new AbortController()
      controllers.push(controller)
      return concat(store.get(cid, { signal: controller.signal, onProgress: this.onProgress }))
    }
    // Отмена и долгая тишина обрывают все попытки сразу.
    let halt!: (e: unknown) => void
    const halted = new Promise<never>((_, reject) => (halt = reject))
    halted.catch(() => {})
    let done = false
    const stop = (reason: unknown): void => {
      done = true
      controllers.forEach((c) => c.abort())
      halt(reason)
    }
    const onAbort = (): void => stop(abortError(this.signal))
    const onRouteChange = (): void => stop(abortError(this.route))
    this.signal.addEventListener('abort', onAbort, { once: true })
    this.route.addEventListener('abort', onRouteChange, { once: true })

    let watchTimer: ReturnType<typeof setTimeout> | undefined
    const watch = (): void => {
      const quiet = Date.now() - this.lastProgress
      if (quiet >= STALL_TIMEOUT_MS) {
        stop(new TransportError('timeout', `no one sent block ${cid.toString()}`))
        return
      }
      watchTimer = setTimeout(watch, STALL_TIMEOUT_MS - quiet)
    }
    watch()

    let rescueTimer: ReturnType<typeof setTimeout> | undefined
    let rootRetry: ReturnType<typeof setTimeout> | undefined
    const viaSession = attempt(this.session)
    let lanTimer: ReturnType<typeof setTimeout> | undefined
    const readLocal = async (search: Promise<BlockStore[]>) => {
      const stores = await search
      if (done || !stores.length) throw notFound()
      // A bad block from a local peer must not cancel a valid network request.
      return Promise.any(
        stores.map(async (store) => {
          const bytes = await attempt(store)
          await verifyBlock(cid, bytes)
          return bytes
        })
      )
    }
    const viaLan = readLocal(this.local)
    const rescue = new Promise<Uint8Array>((resolve) => {
      // Retry only the missing block, even when the public lookup hangs.
      // Never extend the no-progress deadline or widen local dial access.
      const retryLan = () => {
        if (done || !this.foundLan) return
        readLocal(this.renewLocal()).then(resolve, () => {})
        lanTimer = setTimeout(retryLan, RESCUE_RETRY_MS)
      }
      if (this.nearby !== undefined) lanTimer = setTimeout(retryLan, RESCUE_AFTER_MS)
      let started = false
      const tryAgain = (): void => {
        if (done) return
        started = true
        this.renewSession()
        attempt(this.helia.blockstore).then(resolve, () => {
          if (!done) rescueTimer = setTimeout(tryAgain, RESCUE_RETRY_MS)
        })
      }
      // Оба запроса могут зависнуть без ошибки. Один раз ищем корень в
      // свежей сессии, сохраняя прежние соединения и общий минутный лимит.
      if (cid.equals(this.root)) {
        rootRetry = setTimeout(() => {
          if (done) return
          this.renewSession()
          attempt(this.session).then(resolve, () => {})
        }, ROOT_RETRY_MS)
      }
      rescueTimer = setTimeout(tryAgain, RESCUE_AFTER_MS)
      // Сессия сдалась сама (не нашла источников) — не ждём.
      viaSession.catch(() => {
        if (started) return
        clearTimeout(rescueTimer)
        tryAgain()
      })
    })
    try {
      const bytes = await Promise.race([Promise.any([viaSession, viaLan, rescue]), halted])
      this.lastProgress = Date.now()
      touch()
      return bytes
    } finally {
      done = true
      clearTimeout(watchTimer)
      clearTimeout(lanTimer)
      clearTimeout(rootRetry)
      clearTimeout(rescueTimer)
      this.route.removeEventListener('abort', onRouteChange)
      controllers.forEach((c) => c.abort())
      this.signal.removeEventListener('abort', onAbort)
    }
  }
}

/** Куда ведёт имя: для подписи в окне просмотра. */
export interface NameInfo {
  /** ipns — подписанная запись IPNS; dnslink — запись в DNS домена. */
  kind: 'ipns' | 'dnslink'
  name: string
  /** Путь, на который указывает имя: `/ipfs/<cid>/…`. */
  value: string
  /** До когда действительна подписанная запись IPNS. */
  validUntil: Date | null
}

interface Resolved {
  root: CID
  segments: string[]
  name: NameInfo | null
}

/** Ключ имени IPNS: `k51…`/`bafz…` (CID libp2p-key) или `12D3Koo…`/`Qm…` (base58). */
function ipnsKey(name: string): MultihashDigest {
  try {
    if (/^(1|Qm)/.test(name)) return Digest.decode(base58btc.baseDecode(name))
    const cid = parseCid(name)
    if (cid.code === LIBP2P_KEY) return cid.multihash
  } catch {
    // ниже — общий отказ
  }
  throw new VerifyError('malformed', `not an IPNS name: ${name.slice(0, 64)}`)
}

/** Путь из записи IPNS: без %-кодирования, как его пишет Kubo. */
function ipfsPath(value: string): { root: CID; segments: string[] } {
  const m = /^\/ipfs\/([^/]+)(\/.*)?$/.exec(value)
  if (!m?.[1]) throw new NameError('invalid', `the name points to ${value.slice(0, 80)}`)
  return { root: parseCid(m[1]), segments: pathSegments(m[2] ?? '', false) }
}

function nameFailure(e: unknown, signal: AbortSignal): unknown {
  if (signal.aborted) return abortError(signal)
  if (isAbortError(e) || e instanceof VerifyError || e instanceof NameError) return e
  const message = e instanceof Error ? e.message : String(e)
  if (e instanceof Error && e.name === 'RecordsFailedValidationError') {
    return new NameError('invalid', message)
  }
  return new NameError('not-found', message)
}

async function resolveIpns(
  n: Node,
  key: MultihashDigest,
  signal: AbortSignal
): Promise<{ root: CID; segments: string[]; value: string; validUntil: Date | null }> {
  let last: { value: string; record: { validity?: Uint8Array } } | undefined
  try {
    // Имя может вести на другое имя — резолвер проходит цепочку, нужен её конец.
    for await (const step of n.ipns.resolve(key, { signal })) last = step
  } catch (e) {
    throw nameFailure(e, signal)
  }
  if (!last) throw new NameError('not-found', 'empty IPNS resolution')
  return {
    ...ipfsPath(last.value),
    value: last.value,
    validUntil: recordValidity(last.record.validity),
  }
}

async function resolveDnsLink(n: Node, domain: string, signal: AbortSignal): Promise<Resolved> {
  let results: Awaited<ReturnType<DNSLink['resolve']>>
  try {
    results = await n.dnslink.resolve(domain, { signal })
  } catch (e) {
    throw nameFailure(e, signal)
  }
  for (const result of results) {
    if (result.namespace === 'ipfs') {
      const { cid, path } = result as DNSLinkIPFSResult
      const value = `/ipfs/${cid.toString()}${path}`
      return {
        root: cid,
        segments: pathSegments(path),
        name: { kind: 'dnslink', name: domain, value, validUntil: null },
      }
    }
    if (result.namespace === 'ipns') {
      const { value: key, path } = result as DNSLinkIPNSResult
      const inner = await resolveIpns(n, key, signal)
      return {
        root: inner.root,
        segments: [...inner.segments, ...pathSegments(path)],
        name: { kind: 'dnslink', name: domain, value: inner.value + path, validUntil: null },
      }
    }
  }
  throw new NameError('not-found', `no DNSLink record for ${domain}`)
}

async function resolveTarget(n: Node, target: IpfsTarget, signal: AbortSignal): Promise<Resolved> {
  const rest = pathSegments(target.path)
  if (target.namespace === 'ipfs') {
    return { root: parseCid(target.root), segments: rest, name: null }
  }
  // Имя с точкой — домен с DNSLink, иначе ключ IPNS.
  if (target.root.includes('.')) {
    const resolved = await resolveDnsLink(n, target.root, signal)
    return { ...resolved, segments: [...resolved.segments, ...rest] }
  }
  const resolved = await resolveIpns(n, ipnsKey(target.root), signal)
  return {
    root: resolved.root,
    segments: [...resolved.segments, ...rest],
    name: {
      kind: 'ipns',
      name: target.root,
      value: resolved.value,
      validUntil: resolved.validUntil,
    },
  }
}

export interface Opened {
  entity: Entity
  /** Куда вело имя (ipns:// и DNSLink); null — ссылка прямо на CID. */
  name: NameInfo | null
  /** Блоки этой ссылки — для списка папки и записей в ней. */
  source: BlockSource
}

export interface SourceCounts {
  nearby?: number
  providers: number
}

export interface OpenOptions {
  onSources?: (counts: SourceCounts) => void
  /** Отмена: обрывает поиск и скачивание. Когда файл больше не нужен — тоже отменять. */
  signal: AbortSignal
  /** Потолок размера файла. */
  maxBytes: number
}

/**
 * Что по ссылке: каталог или файл, собранный из проверенных блоков. Файл
 * читается потоком по мере потребления `chunks`.
 */
export async function openIpfs(target: IpfsTarget, opts: OpenOptions): Promise<Opened> {
  const route = routeSignal()
  requireIpfsRoute(opts.signal)
  const n = await getNode()
  requireIpfsRoute(route)
  const resolved = await resolveTarget(n, target, opts.signal)
  requireIpfsRoute(route)
  const source = new SessionBlocks(n.helia, resolved.root, opts.signal, opts.onSources)
  const entity = await openEntity(source, resolved.root, resolved.segments, opts.maxBytes)
  return { entity, name: resolved.name, source }
}
