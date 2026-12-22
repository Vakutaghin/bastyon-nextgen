// Коллекции и плейлисты профилей (транзакции 220) и свои, ещё не в блоке.
//
// Что собрано, решает поле `contentTypes`; у коллекций старого клиента его нет —
// тогда смотрим на первые элементы (CLASSIFY_SAMPLE): все видео — видеоплейлист,
// все аудио — аудио, иначе коллекция публикаций. Обложка — своя, а нет её —
// превью первого элемента.
//
// Своё ожидающее (новая, правка, удаление) видно сразу, поверх ответа ноды.
// Нода не примет вторую правку той же коллекции, пока первая не в блоке, и
// правку коллекции, которой ещё нет в блоке: такие изменения ждут здесь и
// уходят сами, когда прошлое подтвердилось. Подтверждение сообщает
// pending-transactions-store (onTransactionSettled).
//
// Личный список, ставший публичным (`create` с `replaces`), удаляется, только
// когда новая коллекция попала в блок: не попала — личный остаётся.

import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { PENDING_COLLECTIONS_PREFIX } from '@/blockchain/constants/storage'
import { onTransactionSettled } from '@/blockchain/core/transactions/broadcast-events'
import {
  CollectionDraftInvalid,
  deleteCollection,
  sendCollection,
} from '@/blockchain/core/actions/collection-action'
import {
  collectionKind,
  fetchCollection,
  fetchCollectionItems,
  fetchProfileCollections,
  type ChainCollection,
} from '@/services/collections/collections-api'
import {
  COLLECTION_EDIT_LIMIT,
  validateCollectionDraft,
  type CollectionDraft,
  type CollectionKind,
} from '@/services/collections/collection-model'
import {
  CLASSIFY_SAMPLE,
  coverOfFirst,
  viewOfDraft,
  withAutoCover,
} from '@/services/collections/collection-preview'
export {
  CLASSIFY_SAMPLE,
  AUTO_COVER_KEY,
  withAutoCover,
} from '@/services/collections/collection-preview'
import { useMediaLibraryStore } from '@/stores/media-library-store'
import { logger } from '@/services/logger'
import type { AdaptedPost } from '@/types/adapted-post'

const log = logger.scope('[collections]')

/** Список профиля свежий столько времени. */
const FRESH_MS = 60_000

export interface CollectionView extends ChainCollection {
  kind: CollectionKind
  /** Обложка: своя или превью первого элемента; null — нет ни того, ни другого. */
  cover: string | null
  /** Превью первого элемента — если своя обложка не загрузится (сервер Up1 недоступен). */
  fallbackCover?: string | null
  /** Своё изменение ещё не в блоке. */
  pending?: 'create' | 'edit' | 'delete'
  /** Изменение ждёт, пока прошлое попадёт в блок. */
  queued?: boolean
  /** Не попало в блок за час. */
  failed?: boolean
}

interface AuthorEntry {
  status: 'loading' | 'ready' | 'error'
  items: CollectionView[]
  loadedAt: number
}

/** Отправленное, но не подтверждённое — переживает перезапуск. */
interface PendingEntry {
  /** txid отправленной транзакции. */
  txid: string
  /** id коллекции: у новой — тот же txid. */
  rootTxid: string
  action: 'create' | 'edit' | 'delete'
  draft: CollectionDraft
  sentAt: number
  failed?: boolean
  /** Новая коллекция — из этого личного списка: удалить его, когда она в блоке. */
  replaces?: string
  beforePublish?: { name: string; ids: string[] }
}

/** Изменение, которое нода пока не примет. */
interface QueuedEntry {
  rootTxid: string
  action: 'edit' | 'delete'
  draft: CollectionDraft
}

interface Stored {
  pending: PendingEntry[]
  queued: QueuedEntry[]
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

/** Черновик правки из коллекции: всё как есть, элементы — новые. */
export function draftOf(
  view: CollectionView,
  contentIds: string[] = view.contentIds
): CollectionDraft {
  return {
    rootTxid: view.txid,
    kind: view.kind,
    caption: view.caption,
    description: view.description,
    image: view.image,
    lang: view.lang,
    contentIds: [...contentIds],
    settings: { ...view.settings },
  }
}

export const useCollectionsStore = defineStore('collections', () => {
  const owner = ref<string | null>(null)
  const authors = ref<Record<string, AuthorEntry>>({})
  const pending = ref<PendingEntry[]>([])
  const queued = ref<QueuedEntry[]>([])
  /** Тип и обложка, уже найденные по элементам (txid текущей версии → вид). */
  const classified = new Map<
    string,
    { kind: CollectionKind; cover: string | null; fallbackCover: string | null }
  >()
  let stopSettled: (() => void) | null = null

  function persist(): void {
    if (!owner.value) return
    try {
      const data: Stored = { pending: pending.value, queued: queued.value }
      storage()?.setItem(`${PENDING_COLLECTIONS_PREFIX}${owner.value}`, JSON.stringify(data))
    } catch {
      /* в памяти до следующего раза */
    }
  }

  function attach(address: string | null): void {
    if (owner.value === address) return
    owner.value = address
    pending.value = []
    queued.value = []
    if (!address) return
    try {
      const raw = storage()?.getItem(`${PENDING_COLLECTIONS_PREFIX}${address}`)
      const stored = raw ? (JSON.parse(raw) as Partial<Stored>) : null
      pending.value = Array.isArray(stored?.pending) ? stored.pending : []
      queued.value = Array.isArray(stored?.queued) ? stored.queued : []
    } catch {
      /* битая копия — начинаем с пустого */
    }
    stopSettled ??= onTransactionSettled(onSettled)
  }

  /**
   * Смена аккаунта: своё ожидающее — у каждого аккаунта своё. Коллекции
   * авторов и найденный тип — публичные данные, их не стираем: сброс идёт
   * уже после входа, и список нового аккаунта, загруженный открытой
   * страницей, пропадал — она висела на «Загружаем…».
   */
  function reset(): void {
    owner.value = null
    pending.value = []
    queued.value = []
  }

  // --- Список профиля ---

  async function classify(list: ChainCollection[]): Promise<CollectionView[]> {
    const unknown = list.filter((c) => !classified.has(c.hash))
    const sample = unknown.flatMap((c) => c.contentIds.slice(0, CLASSIFY_SAMPLE))
    const posts = sample.length ? await fetchCollectionItems(sample).catch(() => []) : []
    const byId = new Map<string, AdaptedPost | null>()
    sample.forEach((id, i) => byId.set(id, posts[i] ?? null))
    await Promise.all(
      unknown.map(async (c) => {
        const items = c.contentIds.slice(0, CLASSIFY_SAMPLE).map((id) => byId.get(id) ?? null)
        const auto = await coverOfFirst(items).catch(() => null)
        classified.set(c.hash, {
          kind: collectionKind(c, items),
          cover: c.image || auto,
          fallbackCover: auto,
        })
      })
    )
    return list.map((c) => {
      const known = classified.get(c.hash)
      return {
        ...c,
        kind: known?.kind ?? collectionKind(c, []),
        cover: known?.cover ?? (c.image || null),
        fallbackCover: known?.fallbackCover ?? null,
      }
    })
  }

  async function loadAuthor(address: string, force = false): Promise<void> {
    const entry = authors.value[address]
    if (!force && entry && (entry.status === 'loading' || Date.now() - entry.loadedAt < FRESH_MS))
      return
    authors.value = {
      ...authors.value,
      [address]: { status: 'loading', items: entry?.items ?? [], loadedAt: entry?.loadedAt ?? 0 },
    }
    try {
      const items = await classify(await fetchProfileCollections(address))
      authors.value = {
        ...authors.value,
        [address]: { status: 'ready', items, loadedAt: Date.now() },
      }
    } catch (e) {
      log.warn('profile collections failed', address, e)
      authors.value = {
        ...authors.value,
        [address]: { status: 'error', items: entry?.items ?? [], loadedAt: Date.now() },
      }
    }
  }

  function statusOf(address: string): AuthorEntry['status'] | 'idle' {
    return authors.value[address]?.status ?? 'idle'
  }

  /** Коллекции автора со своими ожидающими изменениями поверх. */
  function collectionsOf(address: string): CollectionView[] {
    const base = authors.value[address]?.items ?? []
    if (address !== owner.value || (!pending.value.length && !queued.value.length)) return base
    const out = new Map(base.map((c) => [c.txid, c] as const))
    const apply = (
      rootTxid: string,
      action: string,
      draft: CollectionDraft,
      flags: Partial<CollectionView>
    ): void => {
      const prev = out.get(rootTxid) ?? null
      const view = viewOfDraft(prev, rootTxid, address, draft)
      out.set(rootTxid, {
        ...view,
        kind: draft.kind,
        cover: draft.image || prev?.cover || null,
        ...flags,
        ...(action === 'delete' ? { pending: 'delete' } : {}),
      })
    }
    for (const p of pending.value) {
      apply(p.rootTxid, p.action, p.draft, {
        pending: p.action,
        ...(p.failed ? { failed: true } : {}),
      })
    }
    for (const q of queued.value) apply(q.rootTxid, q.action, q.draft, { queued: true })
    const list = [...out.values()]
    // Новые — сверху, как у ноды (по высоте последней правки).
    return list.sort(
      (a, b) => (a.pending === 'create' ? -1 : 0) - (b.pending === 'create' ? -1 : 0)
    )
  }

  function ofKind(address: string, kind: CollectionKind): CollectionView[] {
    return collectionsOf(address).filter((c) => c.kind === kind && c.pending !== 'delete')
  }

  /** Своя коллекция — с ожидающими правками; для редактора и «Добавить в…». */
  function ownCollection(rootTxid: string): CollectionView | null {
    if (!owner.value) return null
    return collectionsOf(owner.value).find((c) => c.txid === rootTxid) ?? null
  }

  // --- Одна коллекция ---

  async function loadCollection(
    txid: string
  ): Promise<{ collection: CollectionView; items: (AdaptedPost | null)[] } | null> {
    const own = ownCollection(txid)
    const chain = own?.pending === 'create' ? null : await fetchCollection(txid)
    // Своё изменение ещё не в блоке — показываем его, история версий — из сети.
    const local = own && (own.pending || own.queued) ? own : null
    const base: ChainCollection | null = local
      ? { ...local, ...(chain?.versions ? { versions: chain.versions } : {}) }
      : chain
    if (!base) return null
    const items = await fetchCollectionItems(base.contentIds)
    const auto = await coverOfFirst(items).catch(() => null)
    const collection: CollectionView = {
      ...(local ?? {}),
      ...base,
      kind: local?.kind ?? collectionKind(base, items),
      cover: base.image || auto,
      fallbackCover: auto,
    }
    return { collection, items }
  }

  // --- Изменения ---

  const busy = computed(
    () => (rootTxid: string) => pending.value.some((p) => p.rootTxid === rootTxid && !p.failed)
  )

  /** Сколько правок уже сделано и ждёт — чтобы не упереться в 5 за месяц. */
  function pendingEditsOf(rootTxid: string): number {
    return pending.value.filter((p) => p.rootTxid === rootTxid && p.action === 'edit' && !p.failed)
      .length
  }

  async function sendNow(
    rootTxid: string | null,
    action: PendingEntry['action'],
    draft: CollectionDraft,
    replaces?: string
  ): Promise<string> {
    const sender = owner.value
    if (action === 'delete') {
      const txid = await deleteCollection(rootTxid!, draft.caption)
      if (sender !== owner.value) return txid
      pending.value = [
        ...pending.value,
        { txid, rootTxid: rootTxid!, action, draft, sentAt: Date.now() },
      ]
      persist()
      return txid
    }
    const library = replaces ? useMediaLibraryStore() : null
    const beforePublish =
      replaces && library?.owner === sender
        ? { name: library.nameOf(replaces), ids: library.ids(replaces) }
        : undefined
    const ready = await withAutoCover(draft)
    if (sender !== owner.value) throw new Error('Collection owner changed')
    const { txid } = await sendCollection(ready)
    if (sender !== owner.value) return txid
    pending.value = [
      ...pending.value,
      {
        txid,
        rootTxid: rootTxid ?? txid,
        action,
        draft: ready,
        sentAt: Date.now(),
        ...(replaces ? { replaces, beforePublish } : {}),
      },
    ]
    persist()
    return txid
  }

  /**
   * Новая коллекция или плейлист. Возвращает её txid. `replaces` — личный
   * список, который она заменяет (стал публичным).
   */
  async function create(draft: CollectionDraft, replaces?: string): Promise<string> {
    const fresh: CollectionDraft = { ...draft }
    delete fresh.rootTxid
    return sendNow(null, 'create', fresh, replaces)
  }

  /** Личный список сейчас публикуется вместо себя — его не трогать. */
  function replacing(listId: string): boolean {
    return pending.value.some((p) => p.replaces === listId && !p.failed)
  }

  /**
   * Правка. Пока прошлое изменение этой коллекции не в блоке, правка ждёт
   * (`queued`) и уйдёт сама; повторные правки в ожидании сливаются в одну.
   */
  async function edit(rootTxid: string, draft: CollectionDraft): Promise<'sent' | 'queued'> {
    const next = { ...draft, rootTxid }
    // Ждущую правку проверяем сразу: уйдёт она без человека, и ошибку он не увидит.
    const invalid = validateCollectionDraft(next)
    if (invalid) throw new CollectionDraftInvalid(invalid)
    if (busy.value(rootTxid)) {
      queued.value = [
        ...queued.value.filter((q) => q.rootTxid !== rootTxid),
        { rootTxid, action: 'edit', draft: next },
      ]
      persist()
      return 'queued'
    }
    await sendNow(rootTxid, 'edit', next)
    return 'sent'
  }

  async function remove(rootTxid: string, draft: CollectionDraft): Promise<'sent' | 'queued'> {
    if (busy.value(rootTxid)) {
      queued.value = [
        ...queued.value.filter((q) => q.rootTxid !== rootTxid),
        { rootTxid, action: 'delete', draft },
      ]
      persist()
      return 'queued'
    }
    await sendNow(rootTxid, 'delete', draft)
    return 'sent'
  }

  /** Добавить публикацию в конец коллекции или убрать её — одной правкой. */
  async function toggleItem(
    view: CollectionView,
    postTxid: string,
    on: boolean
  ): Promise<'sent' | 'queued'> {
    const ids = view.contentIds.filter((id) => id !== postTxid)
    if (on) ids.push(postTxid)
    return edit(view.txid, draftOf(view, ids))
  }

  /** Убрать с экрана то, что за час не попало в блок. */
  function dismissFailed(rootTxid: string): void {
    pending.value = pending.value.filter((p) => !(p.rootTxid === rootTxid && p.failed))
    persist()
  }

  async function onSettled(txid: string, confirmed: boolean): Promise<void> {
    const entry = pending.value.find((p) => p.txid === txid)
    if (!entry) return
    if (!confirmed) {
      pending.value = pending.value.map((p) => (p.txid === txid ? { ...p, failed: true } : p))
      // Ждавшее за ним изменение не уйдёт: основы для правки нет.
      queued.value = queued.value.filter((q) => q.rootTxid !== entry.rootTxid)
      persist()
      return
    }
    pending.value = pending.value.filter((p) => p.txid !== txid)
    persist()
    if (entry.replaces) {
      const library = useMediaLibraryStore()
      // Пока ждали блок, на другом устройстве могли изменить личный список.
      const before = entry.beforePublish ?? {
        name: entry.draft.caption,
        ids: entry.draft.contentIds,
      }
      if (
        library.owner === owner.value &&
        library.nameOf(entry.replaces) === before.name &&
        library.ids(entry.replaces).join() === before.ids.join()
      )
        library.deletePlaylist(entry.replaces)
    }
    if (owner.value) void loadAuthor(owner.value, true)
    const waiting = queued.value.find((q) => q.rootTxid === entry.rootTxid)
    if (!waiting || entry.action === 'delete') return
    queued.value = queued.value.filter((q) => q !== waiting)
    persist()
    const sender = owner.value
    try {
      await sendNow(waiting.rootTxid, waiting.action, waiting.draft)
    } catch (e) {
      if (sender !== owner.value) return
      log.warn('queued change failed', waiting.rootTxid, e)
      queued.value = [...queued.value, waiting]
      persist()
    }
  }

  return {
    owner,
    authors,
    pending,
    queued,
    attach,
    reset,
    loadAuthor,
    statusOf,
    collectionsOf,
    ofKind,
    ownCollection,
    loadCollection,
    busy,
    pendingEditsOf,
    create,
    replacing,
    edit,
    remove,
    toggleItem,
    dismissFailed,
    onSettled,
    EDIT_LIMIT: COLLECTION_EDIT_LIMIT,
  }
})
