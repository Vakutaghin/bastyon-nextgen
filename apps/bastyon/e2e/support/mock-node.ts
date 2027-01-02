import type { Page, Route } from '@playwright/test'
import { HEIGHT, NOW, rpcResult } from './mock-node-rpc'

/**
 * Подменная нода Pocketnet для e2e: отвечает на `/ping` и RPC
 * (`/rpc/<метод>`, `/rpc-ex/<метод>`) у всех `*.pocketnet.app:8899`
 * синтетическими данными той же формы, что у настоящей ноды (сверено с её
 * ответами 28.09.2026). Остальной внешний трафик (картинки, Matrix, PeerTube)
 * обрывается — тесты не зависят от сети и ничего не публикуют.
 *
 * Неизвестный метод получает пустой успешный ответ: экран, которому он не
 * нужен, не должен из-за него падать.
 */

export interface MockProfile {
  /** Уникальный номер профиля в ноде. Влияет на порядок участников при шифровании. */
  id?: number
  address: string
  name: string
  /** Аватар (`i`): адрес картинки. */
  avatar?: string
  reputation?: number
  /** Открытые ключи мессенджера через запятую — без них чат не шифрует. */
  k?: string
  /** Отметки ноды: `moderator`, `shark`. */
  badges?: string[]
  /** Кого он заблокировал (`blocking` полного профиля). */
  blocking?: string[]
  /** Подписчики (`getusersubscribers`). */
  subscribers?: string[]
  /** Адреса для пожертвований (`b`). */
  donations?: Array<{ currency: string; address: string }>
  /** «О себе» (`a`) и сайт (`s`). */
  about?: string
  site?: string
}

export interface MockPost {
  repost?: string
  deleted?: boolean
  txid: string
  address: string
  message: string
  /** Тип поста у ноды: `share` (по умолчанию), `video`, `article`… */
  type?: string
  /** Ссылка поста (`u`), у видео — `peertube://хост/id`. */
  url?: string
  tags?: string[]
  caption?: string
  settings?: Record<string, unknown>
  comments?: number
  /** Сколько оценок (`scoreCnt`). По умолчанию все поставили пять звёзд. */
  scores?: number
  scoreSum?: number
  myVal?: number
  /** Картинки поста (`i`). */
  images?: string[]
  /** Сколько секунд назад опубликован; по умолчанию — по порядку в списке, через 10 минут. */
  ago?: number
  /** id комментария, который нода покажет превью под постом (`lastComment`). */
  lastComment?: string
  /** Только по txid (getrawtransactionwithmessagebyid): в общих лентах его нет — как продвигаемый пост. */
  byIdOnly?: boolean
  /**
   * Язык поста (`l`). С ним лента с языком в запросе отбирает пост, как нода;
   * без него — пост русский и виден на любом языке ленты.
   */
  language?: string
}

export interface MockComment {
  id: string
  postid: string
  address: string
  message: string
  /** Адреса картинок комментария (`images` в msg). */
  images?: string[]
  /** Номер варианта опроса: такой комментарий — голос (helpers/content/poll.ts). */
  pollVote?: { index: number; option: string }
  /** Автор поста заблокировал комментатора: нода ставит `blck_cnt_cmt: 1`. */
  blockedByPostAuthor?: boolean
  /** Лайков у комментария; по умолчанию 0. */
  scoreUp?: number
  myScore?: number
  /** Ответ в ветке: корневой комментарий ветки. */
  parentid?: string
  /** Ответ в ветке: комментарий, которому он адресован. */
  answerid?: string
}

/** Коллекция или плейлист (транзакция 220). */
export interface MockCollection {
  txid: string
  address: string
  caption: string
  contentIds: string[]
  /** 201 — видеоплейлист, 210 — аудио; без поля — как у старого клиента. */
  contentTypes?: number
  image?: string
  description?: string
}

export interface MockNodeData {
  profiles: MockProfile[]
  /** Коллекции: `getprofilecollections` и `getrawtransactionwithmessagebyid`. */
  collections?: MockCollection[]
  posts: MockPost[]
  comments: MockComment[]
  /** На кого подписан вошедший (`getusersubscribes`). */
  subscribes?: string[]
  /** Превью ссылок (`urlPreview`): адрес → OG-теги страницы; без записи — превью нет. */
  linkPreviews?: Record<
    string,
    { title?: string; description?: string; site_name?: string; image?: string }
  >
  /** Настройки аккаунтов (`getaccountsetting`): обложка, цена подписки… */
  settings?: Record<string, Record<string, unknown>>
  /** Облако популярных тегов (`gettags`): подсказки тегов в форме поста. */
  tags?: string[]
  /** Лента бустов (`getboostfeed`): txid поста и сумма буста в сатоши. */
  boosts?: { txid: string; boost: number }[]
  /** Сеть нод для вкладки «Сеть» «Блокчейн-обозревателя». */
  network?: MockNetwork
  /** Каталог мини-приложений (`getapps`), в порядке выдачи. */
  apps?: MockApp[]
  recentCommentIds?: string[]
  recommended?: string[]
}

/** Мини-приложение каталога в плоском формате, который понимает `remote-registry`. */
export interface MockApp {
  id: string
  name: string
  scope: string
  ad?: { r: number }
  description?: string
  tags?: string[]
}

/** Сеть нод: кто с кем соединён и кто в пуле прокси. */
export interface MockNetwork {
  /** Соседи ноды по её адресу: `ip:порт`, inbound — подключилась к ней сама. */
  peers: Record<
    string,
    Array<{ addr: string; inbound?: boolean; version?: string; services?: string }>
  >
  /** Ноды пула прокси — с них начинается обход. */
  pool: string[]
  /** Приложений онлайн на прокси. */
  clients?: number
}

/** Ответы прокси о сети (`/info`) и нод о себе и соседях (`options.node`). */
function networkAnswer(
  network: MockNetwork,
  path: string,
  method: string,
  node: string | undefined
): { data: unknown; node?: string } | null {
  if (path === '/info') {
    const nodes = Object.fromEntries(
      network.pool.map((ip) => [
        `${ip}:38081`,
        {
          node: { version: '0.22.21' },
          users: 3,
          statistic: { percent: 99, time: 120 },
          status: { fork: false, difference: 0 },
        },
      ])
    )
    return {
      data: {
        info: {
          nodeManager: { count: network.pool.length, nodes },
          wss: { clients: network.clients ?? 0, users: Math.round((network.clients ?? 0) / 2) },
          server: { startedDate: '2026-10-29T00:00:00.000Z', middle: { rate: 1.5 } },
        },
      },
    }
  }
  const target = node ?? `${network.pool[0]}:38081`
  const ip = target.replace(/:\d+$/, '')
  if (method === 'getpeerinfo') {
    const peers = network.peers[ip]
    if (!peers) return null
    return {
      node: target,
      data: peers.map((p) => ({
        addr: p.addr,
        services: p.services ?? '0000000000000409',
        relaytxes: true,
        lastsend: NOW,
        lastrecv: NOW,
        conntime: NOW - 86_400,
        timeoffset: 0,
        pingtime: 0.04,
        protocol: 70016,
        version: `/Satoshi:${p.version ?? '0.22.21'}/`,
        inbound: !!p.inbound,
        whitelisted: false,
        banscore: 0,
        startingheight: HEIGHT - 100,
        synced_headers: HEIGHT,
        synced_blocks: HEIGHT,
      })),
    }
  }
  if (method === 'getnodeinfo' && node) {
    if (!network.peers[ip]) return null
    return {
      node: target,
      data: { version: '0.22.21', chain: 'main', lastblock: { height: HEIGHT, hash: 'mockhash' } },
    }
  }
  return null
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

async function answerNode(route: Route, data: MockNodeData): Promise<void> {
  const request = route.request()
  if (request.method() === 'OPTIONS') {
    await route.fulfill({ status: 204, headers: CORS })
    return
  }
  const path = new URL(request.url()).pathname
  if (path === '/ping') {
    await route.fulfill({
      status: 200,
      headers: CORS,
      json: { result: 'success', data: { session: 'mock', v: '0809', height: HEIGHT } },
    })
    return
  }
  const method = path.split('/').pop() ?? ''
  if (data.network && (path === '/info' || method === 'getpeerinfo' || method === 'getnodeinfo')) {
    let node: string | undefined
    try {
      node = (request.postDataJSON() as { options?: { node?: string } })?.options?.node
    } catch {
      node = undefined
    }
    const answer = networkAnswer(data.network, path, method, node)
    if (answer) {
      await route.fulfill({ status: 200, headers: CORS, json: { result: 'success', ...answer } })
    } else {
      await route.fulfill({ status: 408, headers: CORS, json: { error: 'timeout' } })
    }
    return
  }
  if (method === 'urlPreview') {
    let link = ''
    try {
      link = String((request.postDataJSON() as { url?: unknown })?.url ?? '')
    } catch {
      // без тела — превью нет
    }
    await route.fulfill({
      status: 200,
      headers: CORS,
      json: { result: 'success', data: { og: data.linkPreviews?.[link] ?? null } },
    })
    return
  }
  if (/^sendrawtransaction/.test(method)) {
    // Публикация в тестах запрещена: даже по ошибке ничего не уходит в сеть.
    await route.fulfill({ status: 500, headers: CORS, json: { error: 'mock node: no broadcasts' } })
    return
  }
  let params: unknown[]
  try {
    params = (request.postDataJSON() as { parameters?: unknown[] })?.parameters ?? []
  } catch {
    params = []
  }
  // Как настоящая нода (сверено 28.10.2026): полные профили (без '1') с
  // десяти адресов она не успевает собрать и отвечает таймаутом SQL.
  if (
    method === 'getuserprofile' &&
    params[1] !== '1' &&
    Array.isArray(params[0]) &&
    params[0].length >= 10
  ) {
    await route.fulfill({
      status: 500,
      headers: CORS,
      json: {
        error: {
          code: 500,
          message: '{"code":408,"message":"GetAccountProfiles: sql request timeout"}',
        },
      },
    })
    return
  }
  await route.fulfill({
    status: 200,
    headers: CORS,
    json: { result: 'success', data: rpcResult(method, params, data) },
  })
}

/**
 * Включает подменную ноду и обрывает остальной внешний трафик. `allow` —
 * адреса, которые живой тест пускает в настоящую сеть.
 */
export async function useMockNode(
  page: Page,
  data: MockNodeData,
  allow?: (url: string) => boolean
): Promise<void> {
  await page.context().route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, async (route) => {
    const url = route.request().url()
    if (/\.pocketnet\.app:8899\//.test(url)) {
      await answerNode(route, data)
    } else if (allow?.(url)) {
      await route.continue()
    } else {
      await route.abort()
    }
  })
  // Vite forwards even same-origin upload and token requests to PeerTube.
  // Tests with their own page.route handlers still take precedence.
  await page.context().route('**/api/peertube/**', (route) => route.abort())
  // Matrix идёт и через dev-сервер: `localhost:1980/_matrix` он проксирует на
  // боевой matrix.pocketnet.app, и правило выше этот адрес пропускает. Без
  // этого каждый тест со входом отправлял вход тест-мнемоникой на боевой
  // сервер. Свои ответы Matrix тест задаёт через `page.route` — они важнее.
  await page.context().route('**/_matrix/**', async (route) => {
    if (allow?.(route.request().url())) await route.fallback()
    else await route.abort()
  })
}
