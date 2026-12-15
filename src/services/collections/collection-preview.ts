import { fetchMediaInfo } from '@/services/media/media-info'
import { mediaCover, mediaTypeOf } from '@/services/media/media-post'
import type { AdaptedPost } from '@/types/adapted-post'
import { fetchCollectionItems, type ChainCollection } from './collections-api'
import { contentTypesOf, type CollectionDraft } from './collection-model'
/** Сколько первых элементов смотреть, чтобы понять тип коллекции старого клиента. */
export const CLASSIFY_SAMPLE = 5
/** Вид коллекции из черновика — пока нода её не отдаёт. */
export function viewOfDraft(
  base: ChainCollection | null,
  rootTxid: string,
  address: string,
  draft: CollectionDraft
): ChainCollection {
  return {
    txid: rootTxid,
    hash: rootTxid,
    address,
    contentTypes: contentTypesOf(draft.kind) ?? null,
    caption: draft.caption.trim(),
    description: draft.description.trim(),
    image: draft.image.trim(),
    lang: draft.lang,
    contentIds: [...draft.contentIds],
    settings: { ...(draft.settings ?? {}), ...(draft.description ? { m: draft.description } : {}) },
    edited: !!base,
    ...(base?.height ? { height: base.height } : {}),
  }
}

/** Обложка по умолчанию — превью первого доступного элемента. */
export async function coverOfFirst(posts: (AdaptedPost | null)[]): Promise<string | null> {
  const first = posts.find(
    (p): p is AdaptedPost => !!p && (!!mediaTypeOf(p) || p.images.length > 0)
  )
  if (!first) return null
  if (!mediaTypeOf(first)) return first.images[0] ?? null
  const info = await fetchMediaInfo([first.videoUrl!])
  return mediaCover(first, info.get(first.videoUrl!))
}

/** Ключ настроек `s`: обложка подставлена сама — превью первого элемента. */
export const AUTO_COVER_KEY = 'ac'

/**
 * Обложка по умолчанию. Своей нет (или стоит прежняя автоматическая) — берём
 * превью первого элемента и помечаем в настройках, что она автоматическая:
 * сменится первый элемент — сменится и обложка. Свою обложку не трогаем.
 * В транзакцию она идёт ссылкой — старый клиент тоже её покажет.
 */
export async function withAutoCover(draft: CollectionDraft): Promise<CollectionDraft> {
  const settings = { ...(draft.settings ?? {}) }
  const auto =
    typeof settings[AUTO_COVER_KEY] === 'string' ? (settings[AUTO_COVER_KEY] as string) : ''
  const image = draft.image.trim()
  if (image && image !== auto) {
    delete settings[AUTO_COVER_KEY]
    return { ...draft, settings }
  }
  const head = draft.contentIds.slice(0, CLASSIFY_SAMPLE)
  const items = head.length ? await fetchCollectionItems(head).catch(() => []) : []
  const cover = await coverOfFirst(items).catch(() => null)
  if (cover) settings[AUTO_COVER_KEY] = cover
  else delete settings[AUTO_COVER_KEY]
  return { ...draft, image: cover ?? '', settings }
}
