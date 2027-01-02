/** Ответы ноды на запросы контента и профилей. Транспорт и запрет отправки остаются в mock-node. */
import type { MockComment, MockCollection, MockNodeData, MockPost, MockProfile } from './mock-node'

export const HEIGHT = 4_037_000
export const NOW = Math.floor(Date.now() / 1000)

function profileJson(p: MockProfile) {
  return {
    hash: `hash-${p.address}`,
    address: p.address,
    id: p.id ?? 1000 + p.name.length,
    name: p.name,
    i: p.avatar ?? '',
    b: JSON.stringify(p.donations ?? []),
    r: '',
    postcnt: 3,
    dltdcnt: 0,
    reputation: p.reputation ?? 120,
    subscribes_count: 1,
    subscribers_count: 2,
    blockings_count: p.blocking?.length ?? 0,
    blockers_count: 0,
    likers_count: 5,
    k: p.k ?? '',
    a: p.about ?? '',
    l: 'ru',
    s: p.site ?? '',
    update: NOW - 86_400,
    regdate: NOW - 90 * 86_400,
    flags: {},
    firstFlags: {},
    actions: 10,
    bans: {},
    badges: p.badges ?? [],
    ...(p.blocking ? { blocking: p.blocking } : {}),
  }
}

function postJson(post: MockPost, data: MockNodeData, index: number) {
  const author = data.profiles.find((p) => p.address === post.address)
  return {
    hash: post.txid,
    txid: post.txid,
    id: 37_000_000 + index,
    address: post.address,
    time: NOW - (post.ago ?? 600 * (index + 1)),
    l: post.language ?? 'ru',
    type: post.type ?? 'share',
    c: post.caption ?? '',
    m: post.message,
    u: post.url ?? '',
    t: post.tags ?? ['bastyon'],
    i: post.images ?? [],
    s: { a: '', v: '', videos: [], image: '', f: '0', c: '', t: '0', ...post.settings },
    scoreCnt: post.scores ?? 0,
    scoreSum: post.scoreSum ?? (post.scores ?? 0) * 5,
    myVal: post.myVal,
    reposted: 0,
    ...(post.repost ? { repost: post.repost } : {}),
    ...(post.deleted ? { deleted: true } : {}),
    comments: post.comments ?? 0,
    versions: [],
    flags: {},
    lastComment: lastCommentJson(post, data),
    userprofile: author ? profileJson(author) : undefined,
  }
}

/** Превью последнего комментария, как в ленте ноды: без профиля автора. */
function lastCommentJson(post: MockPost, data: MockNodeData) {
  if (!post.lastComment) return null
  const index = (data.comments ?? []).findIndex((c) => c.id === post.lastComment)
  if (index < 0) return null
  const comment: Partial<ReturnType<typeof commentJson>> = commentJson(
    data.comments[index]!,
    index,
    data
  )
  delete comment.userprofile
  return comment
}

function commentJson(c: MockComment, index: number, data: MockNodeData) {
  const body = c.pollVote
    ? {
        message: `🗳 ${c.pollVote.option}`,
        url: '',
        images: [],
        info: JSON.stringify({ poll: c.pollVote.index }),
      }
    : { message: c.message, url: '', images: c.images ?? [], info: '' }
  return {
    id: c.id,
    cid: 37_100_000 + index,
    edit: false,
    deleted: false,
    postid: c.postid,
    address: c.address,
    time: NOW - 300 + index,
    timeUpd: NOW - 300 + index,
    block: HEIGHT - 5,
    msg: JSON.stringify(body),
    parentid: c.parentid ?? '',
    answerid: c.answerid ?? '',
    scoreUp: c.scoreUp ?? 0,
    myScore: c.myScore,
    scoreDown: 0,
    children: data.comments.filter((r) => r.parentid === c.id).length,
    flags: {},
    type: 204,
    ...(c.blockedByPostAuthor ? { blck_cnt_cmt: 1 } : {}),
    userprofile: profileOf(c.address, data),
  }
}

function profileOf(address: string, data: MockNodeData) {
  const profile = data.profiles.find((p) => p.address === address)
  return profile ? profileJson(profile) : undefined
}

/** Коллекция в раскладке `getprofilecollections`: элементы строкой JSON, настройки строкой. */
function collectionListJson(c: MockCollection, index: number) {
  return {
    txid: c.txid,
    id: 900 + index,
    contentIds: JSON.stringify(c.contentIds),
    address: c.address,
    l: 'ru',
    type: 'collection',
    c: c.caption,
    i: c.image ?? '',
    s: c.description ? JSON.stringify({ m: c.description }) : '',
    height: HEIGHT - 10,
    ...(c.contentTypes ? { contentTypes: String(c.contentTypes) } : {}),
  }
}

/** Одна коллекция — в раскладке поста, как отдаёт `getrawtransactionwithmessagebyid`. */
function collectionShareJson(c: MockCollection, index: number, data: MockNodeData) {
  return {
    hash: c.txid,
    txid: c.txid,
    id: 900 + index,
    repost: JSON.stringify(c.contentIds),
    address: c.address,
    time: NOW - 3600,
    l: 'ru',
    type: 'collection',
    c: c.caption,
    m: c.image ?? '',
    t: c.description ? { m: c.description } : {},
    versions: [],
    userprofile: profileOf(c.address, data),
  }
}

/** Язык ленты в запросе (4-й параметр) отбирает посты, у которых язык задан. */
function inLanguage(post: MockPost, params: unknown[]): boolean {
  const lang = params[3]
  return !lang || !post.language || post.language === lang
}

export function rpcResult(method: string, params: unknown[], data: MockNodeData): unknown {
  switch (method) {
    case 'getprofilecollections': {
      const address = params[10] as string
      return {
        height: HEIGHT,
        contents: (data.collections ?? [])
          .map((c, i) => [c, i] as const)
          .filter(([c]) => c.address === address)
          .map(([c, i]) => collectionListJson(c, i)),
      }
    }
    case 'getprofilefeed': {
      // Лента автора, как у ноды: свежие первыми, страница — после поста `txid`.
      // Типы и теги отбирают посты; порядок — по оценкам, комментариям или
      // от старых (orderby, ascdesc), как у ноды.
      const [, fromTxid, count, , tags, types, , , , , address, , orderby, ascdesc] = params as [
        unknown,
        string,
        number,
        unknown,
        string[] | undefined,
        string[] | undefined,
        ...unknown[],
      ]
      const wantTags = (Array.isArray(tags) ? tags : []).map((t) => decodeURIComponent(t))
      const wantTypes = Array.isArray(types) ? types : []
      const rank = (p: ReturnType<typeof postJson>): number =>
        orderby === 'score' ? p.scoreCnt : orderby === 'comment' ? p.comments : p.time
      const own = data.posts
        .map((p, i) => [p, i] as const)
        .filter(([p]) => inLanguage(p, params))
        .filter(([p]) => !wantTypes.length || wantTypes.includes(p.type ?? 'share'))
        .map(([p, i]) => postJson(p, data, i))
        .filter((p) => !wantTags.length || p.t.some((t) => wantTags.includes(t)))
        .filter((p) => !address || p.address === address)
        .sort((a, b) => (ascdesc === 'asc' ? rank(a) - rank(b) : rank(b) - rank(a)))
      const start = fromTxid ? own.findIndex((p) => p.txid === fromTxid) + 1 : 0
      return {
        height: HEIGHT,
        contents: own.slice(start, start + (count || own.length)),
        users: [],
        videos: {},
      }
    }
    case 'getsubscribesfeed': {
      // Лента подписок вошедшего (`subscribes`): свежие первыми, страница — после `txid`.
      const [, fromTxid, count] = params as [unknown, string, number]
      const followed = new Set(data.subscribes ?? [])
      const feed = data.posts
        .map((p, i) => [p, i] as const)
        .filter(([p]) => inLanguage(p, params))
        .map(([p, i]) => postJson(p, data, i))
        .filter((p) => followed.has(p.address))
        .sort((a, b) => b.time - a.time)
      const start = fromTxid ? feed.findIndex((p) => p.txid === fromTxid) + 1 : 0
      return {
        height: HEIGHT,
        contents: feed.slice(start, start + (count || feed.length)),
        users: [],
        videos: {},
      }
    }
    case 'gethierarchicalstrip':
    case 'gethistoricalstrip':
    case 'gettopfeed':
      return {
        height: HEIGHT,
        contents: data.posts
          .map((p, i) => [p, i] as const)
          .filter(([p]) => !p.byIdOnly && inLanguage(p, params))
          .map(([p, i]) => postJson(p, data, i)),
        users: [],
        videos: {},
      }
    case 'getrawtransactionwithmessagebyid': {
      // Как у настоящей ноды: на id комментария — null.
      const ids = (params[0] as string[]) ?? []
      return ids.map((id) => {
        const ci = (data.collections ?? []).findIndex((c) => c.txid === id)
        if (ci >= 0) return collectionShareJson(data.collections![ci]!, ci, data)
        const i = data.posts.findIndex((p) => p.txid === id)
        return i < 0 ? null : postJson(data.posts[i]!, data, i)
      })
    }
    case 'getuserprofile': {
      const addresses = (params[0] as string[]) ?? []
      return data.profiles.filter((p) => addresses.includes(p.address)).map(profileJson)
    }
    case 'searchusers': {
      // [текст, 'users', блок, сдвиг, сколько]: имя содержит текст, без учёта регистра.
      const text = String(params[0] ?? '').toLowerCase()
      const count = Number(params[4] ?? 10)
      return data.profiles
        .filter((p) => (p.name ?? '').toLowerCase().includes(text))
        .slice(0, count)
        .map(profileJson)
    }
    case 'search': {
      // [текст, тип, блок, сдвиг, сколько, автор?]: посты (у `videos` — только
      // ролики), где слово есть в заголовке или тексте; с автором — только его
      // (поиск в профиле).
      const [text, type, , start = 0, count = 10, author] = params as [
        string,
        string,
        number,
        number?,
        number?,
        string?,
      ]
      if (type === 'tags') {
        const tags = (data.tags ?? []).filter((tag) =>
          tag.toLowerCase().includes(text.toLowerCase())
        )
        return {
          tags: {
            data: tags.slice(start, start + count).map((tag) => ({
              tag,
              count: data.posts.filter((post) => post.tags?.includes(tag)).length,
            })),
          },
        }
      }
      if (type !== 'posts' && type !== 'videos') return {}
      const needle = String(text ?? '').toLowerCase()
      const found = data.posts
        .map((p, i) => [p, i] as const)
        .filter(([p]) => type !== 'videos' || p.type === 'video')
        .filter(([p]) => !author || p.address === author)
        .filter(([p]) => `${p.caption ?? ''} ${p.message}`.toLowerCase().includes(needle))
        .map(([p, i]) => postJson(p, data, i))
      return { posts: { data: found.slice(start, start + count) } }
    }
    case 'getrecommendedaccountbyaddress':
    case 'gettopaccounts':
      return data.profiles.filter((p) => data.recommended?.includes(p.address)).map(profileJson)
    case 'getlastcomments':
      return (data.recentCommentIds ?? []).flatMap((id, i) => {
        const item = data.comments.find((c) => c.id === id)
        if (!item) return []
        return [
          {
            ...commentJson(item, i, data),
            addressContent: data.posts.find((p) => p.txid === item.postid)?.address,
            addressCommentParent: data.comments.find((c) => c.id === item.parentid)?.address,
            addressCommentAnswer: data.comments.find((c) => c.id === item.answerid)?.address,
          },
        ]
      })
    case 'getcomments': {
      // [пост, ветка, читатель, id]: со списком id — эти комментарии с любого
      // поста; иначе корневые комментарии поста или ответы ветки.
      const [postId, parentId, , ids] = params as [string, string, string, string[]?]
      return data.comments
        .map((c, i) => [c, i] as const)
        .filter(([c]) =>
          ids?.length
            ? ids.includes(c.id)
            : c.postid === postId && (c.parentid ?? '') === (parentId ?? '')
        )
        .map(([c, i]) => commentJson(c, i, data))
    }
    case 'getusersubscribers': {
      // [адрес, порядок, по убыванию, смещение, сколько]. Как у настоящей
      // ноды: по репутации — с репутацией ×10, смещение не учитывается.
      const [owner, orderBy, , , limit] = params as [string, string?, boolean?, number?, number?]
      const list = data.profiles.find((p) => p.address === owner)?.subscribers ?? []
      // Без порядка — тоже с репутацией и высотой блока подписки: последний в
      // списке подписался позже всех.
      const repOf = (address: string) =>
        (data.profiles.find((p) => p.address === address)?.reputation ?? 120) * 10
      if (orderBy !== 'reputation')
        return list.map((address, i) => ({
          address,
          private: 0,
          reputation: repOf(address),
          height: 1000 + i,
        }))
      return list
        .map((address) => ({
          address,
          private: 0,
          reputation: repOf(address),
        }))
        .sort((a, b) => b.reputation - a.reputation)
        .slice(0, limit || 10)
    }
    case 'getuserblockings':
      // [адрес, 1, …] — с флагом 1 нода отдаёт одни адреса. Без этого метода
      // список блокировок у всех пуст, и подписчики шли с заблокированными.
      return data.profiles.find((p) => p.address === params[0])?.blocking ?? []
    case 'getuseraddress': {
      const name = String(params[0] ?? '').toLowerCase()
      const owner = data.profiles.find((p) => p.name.toLowerCase() === name)
      return owner ? [{ name: owner.name, address: owner.address }] : []
    }
    case 'getusersubscribes':
      // Поле с опечаткой, как у настоящей ноды.
      return (data.subscribes ?? []).map((adddress, i) => ({
        adddress,
        private: 0,
        reputation: (data.profiles.find((p) => p.address === adddress)?.reputation ?? 120) * 10,
        height: 1000 + i,
      }))
    case 'getaccountsetting': {
      // Нода отдаёт настройки JSON-строкой; у аккаунта без них — пусто.
      const settings = data.settings?.[params[0] as string]
      return settings ? JSON.stringify(settings) : ''
    }
    case 'gettags':
      return (data.tags ?? []).map((tag, i) => ({ tag, count: 100 - i }))
    case 'getboostfeed':
      return { height: HEIGHT, boosts: data.boosts ?? [] }
    case 'getnodeinfo':
      return { lastblock: { height: HEIGHT } }
    case 'getapps': {
      // Параметры здесь — объект, а `pageStart` — номер страницы, не смещение.
      const {
        pageStart = 0,
        pageSize = 20,
        search = '',
      } = params as unknown as {
        search?: string
        pageStart?: number
        pageSize?: number
      }
      const query = search.trim().toLowerCase()
      return (data.apps ?? [])
        .filter(
          (app) =>
            !query ||
            [app.name, app.description].some((text) => text?.toLowerCase().includes(query))
        )
        .slice(pageStart * pageSize, (pageStart + 1) * pageSize)
    }
    default:
      return []
  }
}
