import { pendingActions, settleAction } from '@nextgen/pocketnet/actions/journal'
/**
 * Транзакции, которые ушли в сеть и ждут блока, — для «песочных часов» в шапке:
 * - продвижение, переводы, донаты и оплаты;
 * - правки и удаления, оценки комментариев;
 * - профиль и регистрация, подписки, блокировки, жалобы.
 * Новые посты и комментарии здесь тоже отслеживаются, но в часах их показывают
 * свои сторы (pending-posts, comments) — с текстом; они узнают о блоке по
 * onTransactionSettled. Оценки постов проверяет pending-ratings.
 *
 * Отправку сообщает transaction-sender (broadcast-events), так что новая
 * операция попадёт сюда сама. Ожидание снимается, когда транзакция в блоке:
 * событие WS по txid или проверка ноды (getrawtransaction) — по таймеру, на
 * каждом новом блоке, после переподключения WS и при возврате в приложение:
 * событие WS по адресу теряется, если сокет в это время был закрыт. Не
 * подтвердилась за час (отложенный пост — за час после своего времени) —
 * убираем, чтобы часы не висели вечно. Список хранится по аккаунтам: ожидание
 * переживает перезапуск.
 */

import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref } from 'vue'

import {
  notifyTransactionSettled,
  onTransactionBroadcast,
  type BroadcastedTransaction,
  type PendingKind,
  type PendingMeta,
} from '@/blockchain/core/transactions/broadcast-events'
import { getByPRC } from '@/helpers/api/request'
import { rpcEndpoints } from '@nextgen/pocketnet/network'
import { wsService } from '@/blockchain/ws/ws-service'
import { isMobileAppInBackground, onAppForeground } from '@/helpers/common/app-foreground'
import { Capacitor } from '@capacitor/core'

export interface PendingTransaction {
  txid: string
  kind: PendingKind
  createdAt: number
  /** Отложенный пост: раньше этого времени (мс) в блок не попадёт. */
  notBefore?: number
  postId?: string
  address?: string
  title?: string
  amount?: number
  /** Оценка комментария: какого и с каким знаком. */
  commentId?: string
  score?: 1 | -1
}

const STORAGE_PREFIX = 'BST_PENDING_TX_'
export const PENDING_TX_TTL_MS = 60 * 60 * 1000
/** Как часто спрашивать ноду, если WS подтверждение не принёс. */
export const PENDING_TX_CHECK_MS = 20_000
/** Сколько транзакций проверять за раз. */
const CHECK_BATCH = 10

/** Их показывают свои сторы с текстом поста и комментария; здесь — только ожидание блока. */
const SHOWN_ELSEWHERE: ReadonlySet<PendingKind> = new Set<PendingKind>(['post', 'comment'])

/** До какого времени ждать блока: час, у отложенного поста — час после его времени. */
export function pendingDeadline(item: Pick<PendingTransaction, 'createdAt' | 'notBefore'>): number {
  return Math.max(item.createdAt, item.notBefore ?? 0) + PENDING_TX_TTL_MS
}

/** Вид ожидания по типу транзакции; подпись отправителя важнее. */
export function pendingKindOf(operationType: string, meta: PendingMeta): PendingKind {
  if (meta.kind) return meta.kind
  switch (operationType) {
    case 'contentBoost':
      return 'boost'
    case 'transaction':
      return 'transfer'
    case 'userInfo':
      return 'profile'
    case 'subscribe':
    case 'subscribePrivate':
      return 'subscribe'
    case 'unsubscribe':
      return 'unsubscribe'
    case 'blocking':
      return 'block'
    case 'unblocking':
      return 'unblock'
    case 'modFlag':
      return 'complaint'
    case 'contentDelete':
      return 'postDelete'
    case 'commentDelete':
      return 'commentDelete'
    case 'commentEdit':
      return 'commentEdit'
    case 'cScore':
      return 'commentScore'
    case 'collection':
      return 'collection'
    default:
      return 'other'
  }
}

/**
 * Транзакция в блоке. Нода Pocketnet отдаёт в подробном getrawtransaction
 * `blockHash` и `height`, а `confirmations` — нет; `blockhash` и
 * `confirmations` — формат Bitcoin, на случай другой ноды.
 */
export function isConfirmed(data: unknown, txid?: string): boolean {
  if (!data || typeof data !== 'object') return false
  const tx = data as {
    txid?: unknown
    blockHash?: unknown
    blockhash?: unknown
    height?: unknown
    confirmations?: unknown
  }
  if (txid && typeof tx.txid === 'string' && tx.txid !== txid) return false
  const hash = tx.blockHash ?? tx.blockhash
  return (
    (typeof hash === 'string' && hash.length > 0) ||
    (typeof tx.height === 'number' && tx.height > 0) ||
    (typeof tx.confirmations === 'number' && tx.confirmations > 0)
  )
}

function readStored(address: string): PendingTransaction[] {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + address)
    const list = raw ? (JSON.parse(raw) as PendingTransaction[]) : []
    return Array.isArray(list) ? list.filter((i) => i && typeof i.txid === 'string') : []
  } catch {
    return []
  }
}

function writeStored(address: string, items: PendingTransaction[]): void {
  try {
    if (items.length) localStorage.setItem(STORAGE_PREFIX + address, JSON.stringify(items))
    else localStorage.removeItem(STORAGE_PREFIX + address)
  } catch {
    // Хранилище недоступно — ожидание живёт до перезапуска.
  }
}

export const usePendingTransactionsStore = defineStore('pending-transactions', () => {
  const items = ref<PendingTransaction[]>([])
  /** Аккаунт, чьи ожидания на экране. */
  const owner = ref<string | null>(null)

  let stopBroadcast: (() => void) | null = null
  let stopWs: (() => void) | null = null
  let stopBlock: (() => void) | null = null
  let stopOpen: (() => void) | null = null
  let stopVisibility: (() => void) | null = null
  let timer: ReturnType<typeof setInterval> | null = null
  let cursor = 0
  let checking = false
  /** Проверку попросили, пока шла прежняя: повторить сразу после неё. */
  let checkAgain = false

  /** Что показывать в часах: посты и комментарии показывают свои сторы. */
  const listed = computed(() => items.value.filter((i) => !SHOWN_ELSEWHERE.has(i.kind)))
  const count = computed(() => listed.value.length)

  const persist = () => {
    if (owner.value) writeStored(owner.value, items.value)
  }

  function add(tx: BroadcastedTransaction): void {
    if (!owner.value || items.value.some((i) => i.txid === tx.txid)) return
    const { meta } = tx
    items.value = [
      ...items.value,
      {
        txid: tx.txid,
        kind: pendingKindOf(tx.operationType, meta),
        createdAt: Date.now(),
        ...(meta.notBefore ? { notBefore: meta.notBefore } : {}),
        ...(meta.postId ? { postId: meta.postId } : {}),
        ...(meta.address ? { address: meta.address } : {}),
        ...(meta.title ? { title: meta.title } : {}),
        ...(meta.amount ? { amount: meta.amount } : {}),
        ...(meta.commentId && meta.score ? { commentId: meta.commentId, score: meta.score } : {}),
      },
    ]
    persist()
    ensureTimer()
  }

  /** Транзакция в блоке — ожидание снято. */
  function confirm(txid: string): void {
    if (!txid || !items.value.some((i) => i.txid === txid)) return
    items.value = items.value.filter((i) => i.txid !== txid)
    persist()
    ensureTimer()
    notifyTransactionSettled(txid, true)
    if (owner.value) settleAction(txid, true, owner.value)
  }

  function cleanupExpired(now: number = Date.now()): void {
    const journal = new Set(
      owner.value
        ? pendingActions(owner.value)
            .filter((r) => r.inputs)
            .map((r) => r.transaction)
        : []
    )
    const fresh = items.value.filter((i) => journal.has(i.txid) || now < pendingDeadline(i))
    if (fresh.length === items.value.length) return
    const expired = items.value.filter((i) => !fresh.includes(i))
    items.value = fresh
    persist()
    for (const item of expired) notifyTransactionSettled(item.txid, false)
  }

  // Evaluate the time on every request, including the second check when the
  // user confirms a design switch. A computed getter would cache the old time.
  function awaitingBlock(now = Date.now()): PendingTransaction[] {
    return items.value.filter(
      ({ kind, notBefore }) =>
        kind !== 'post' ||
        typeof notBefore !== 'number' ||
        !Number.isFinite(notBefore) ||
        notBefore <= now
    )
  }

  /** Спросить ноду про самые старые ожидания: WS мог подтверждение пропустить. */
  async function checkWithNode(): Promise<void> {
    // Свёрнутое мобильное приложение ноду не спрашивает (таймер и каждый блок
    // будили бы радио часами, пока играет звук): спросим при возвращении.
    // Подтверждение по WebSocket приходит и в фоне.
    if (isMobileAppInBackground()) return
    if (checking) {
      checkAgain = true
      return
    }
    checking = true
    try {
      cleanupExpired()
      // Отложенный пост до своего времени в блок не попадёт — ноду не дёргаем.
      const currentOwner = owner.value
      const eligible = awaitingBlock().sort((a, b) => a.createdAt - b.createdAt)
      if (cursor >= eligible.length) cursor = 0
      const batch = eligible.slice(cursor, cursor + CHECK_BATCH)
      cursor += batch.length
      for (const item of batch) {
        try {
          const res = await getByPRC({
            method: rpcEndpoints.getRawTransaction,
            parameters: [item.txid, 1],
            options: { auth: false, timeout: 15_000 },
            cachehash: `${item.txid}-${Date.now()}`,
          })
          const data =
            res && typeof res === 'object' && 'data' in res ? (res as { data?: unknown }).data : res
          if (currentOwner !== owner.value) return
          if (isConfirmed(data, item.txid)) confirm(item.txid)
        } catch {
          // Нода не знает или не ответила — спросим в следующий раз.
        }
      }
    } finally {
      checking = false
      if (checkAgain) {
        checkAgain = false
        void checkWithNode()
      }
    }
  }

  /** Есть чего ждать — спросить ноду сейчас, не дожидаясь таймера. */
  function checkSoon(): void {
    if (items.value.length) void checkWithNode()
  }

  function ensureTimer(): void {
    if (items.value.length && !timer) {
      timer = setInterval(() => void checkWithNode(), PENDING_TX_CHECK_MS)
    } else if (!items.value.length && timer) {
      clearInterval(timer)
      timer = null
    }
  }

  /**
   * Показать ожидания аккаунта (с прошлого запуска тоже) и слушать новые
   * отправки и подтверждения. Зовётся при каждой смене адреса (вход, смена
   * аккаунта, выход — null); тот же адрес ничего не меняет.
   */
  function init(address: string | null): void {
    if (!stopBroadcast) stopBroadcast = onTransactionBroadcast(add)
    if (!stopWs) {
      stopWs = wsService.on('transaction', (data) => {
        const txid = (data?.txid as string | undefined) || ''
        if (txid) confirm(txid)
      })
    }
    // Новый блок — наши транзакции могли в него попасть; сокет переподключился —
    // события по адресу, пришедшие без нас, потеряны.
    if (!stopBlock) stopBlock = wsService.on('block', checkSoon)
    if (!stopOpen) stopOpen = wsService.on('open', checkSoon)
    // Вернулись в приложение: таймер в фоне (телефон, свёрнутое окно) стоял.
    // В мобильном — по сигналу Capacitor: он приходит сразу, а видимость
    // страницы — с опозданием, и проверка шла бы дважды.
    if (!stopVisibility && Capacitor.isNativePlatform()) {
      stopVisibility = onAppForeground(checkSoon)
    } else if (!stopVisibility && typeof document !== 'undefined') {
      const onVisible = () => {
        if (document.visibilityState === 'visible') checkSoon()
      }
      document.addEventListener('visibilitychange', onVisible)
      stopVisibility = () => document.removeEventListener('visibilitychange', onVisible)
    }
    if (address === owner.value) return
    cursor = 0
    owner.value = address
    items.value = address ? readStored(address) : []
    if (address)
      for (const r of pendingActions(address)) {
        if (r.inputs && r.transaction)
          add({ txid: r.transaction, operationType: r.type, meta: { title: r.application } })
      }
    cleanupExpired()
    ensureTimer()
    if (items.value.length) void checkWithNode()
  }

  onScopeDispose(() => {
    stopBroadcast?.()
    stopWs?.()
    stopBlock?.()
    stopOpen?.()
    stopVisibility?.()
    if (timer) clearInterval(timer)
  })

  /** Своя оценка комментария, которая ещё ждёт блока; null — такой нет. */
  function commentScoreOf(commentId: string): 1 | -1 | null {
    if (!commentId) return null
    for (const item of items.value) {
      if (item.kind === 'commentScore' && item.commentId === commentId && item.score) {
        return item.score
      }
    }
    return null
  }

  return {
    items,
    listed,
    owner,
    count,
    init,
    add,
    confirm,
    cleanupExpired,
    awaitingBlock,
    checkWithNode,
    commentScoreOf,
  }
})
