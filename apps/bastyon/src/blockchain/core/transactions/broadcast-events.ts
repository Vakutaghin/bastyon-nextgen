/**
 * Отправленные транзакции — для «песочных часов» в шапке
 * (stores/pending-transactions-store): всё, что ушло в сеть, ждёт блока, и
 * человек должен это видеть. Модуль блокчейна про сторы не знает — он
 * сообщает об отправке, стор слушает.
 */

/** Чем подписать ожидание. Пост и человек — ссылки: заголовок и имя подтянутся из кэша. */
export interface PendingMeta {
  /** Адрес отправителя на момент подписания платежа. */
  sender?: string
  /** Вид операции, если по типу транзакции его не понять (донат, оплата, правка поста). */
  kind?: PendingKind
  /** Пост, к которому относится операция. */
  postId?: string
  /** Человек: получатель перевода, автор, на кого подписались. */
  address?: string
  /** Готовая подпись: имя мини-приложения, ник при регистрации. */
  title?: string
  /** Сумма в PKOIN. */
  amount?: number
  /** Отложенный пост: в блок попадёт не раньше этого времени, мс. */
  notBefore?: number
  /** Оценка комментария: какого и с каким знаком — чтобы отметка пережила перезапуск. */
  commentId?: string
  score?: 1 | -1
}

export type PendingKind =
  | 'post'
  | 'comment'
  | 'boost'
  | 'transfer'
  | 'donate'
  | 'paidSubscription'
  | 'paidSubscriptionPrice'
  | 'payment'
  | 'postEdit'
  | 'postDelete'
  | 'postPin'
  | 'commentEdit'
  | 'commentDelete'
  | 'commentScore'
  | 'pollVote'
  | 'profile'
  | 'registration'
  | 'subscribe'
  | 'unsubscribe'
  | 'block'
  | 'unblock'
  | 'complaint'
  | 'collection'
  | 'collectionEdit'
  | 'collectionDelete'
  | 'other'

export interface BroadcastedTransaction {
  txid: string
  operationType: string
  meta: PendingMeta
}

/** Подпись из текста: одна строка, не длиннее `max`; статья (JSON Editor.js) не годится. */
export function pendingSnippet(text: unknown, max = 80): string | undefined {
  if (typeof text !== 'string') return undefined
  const line = text.replace(/\s+/g, ' ').trim()
  if (!line || line.startsWith('{')) return undefined
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

type Listener = (tx: BroadcastedTransaction) => void

const listeners = new Set<Listener>()

/** Подписаться на отправленные транзакции; возвращает отписку. */
export function onTransactionBroadcast(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Транзакция ушла в сеть (txid известен). Ошибка слушателя отправку не ломает. */
export function notifyTransactionBroadcast(tx: BroadcastedTransaction): void {
  for (const listener of listeners) {
    try {
      listener(tx)
    } catch (e) {
      console.warn('[broadcast-events] listener failed', e)
    }
  }
}

/**
 * Ожидание по транзакции снято: `confirmed` — она в блоке; `false` — за час так
 * и не попала в блок (вероятно, выпала из mempool). Сообщает
 * pending-transactions-store; слушают те, кто ждёт блока, чтобы сделать
 * следующий шаг (отложенная отписка и т. п.).
 */
type SettledListener = (txid: string, confirmed: boolean) => void

const settledListeners = new Set<SettledListener>()

/** Подписаться на снятие ожиданий; возвращает отписку. */
export function onTransactionSettled(listener: SettledListener): () => void {
  settledListeners.add(listener)
  return () => {
    settledListeners.delete(listener)
  }
}

export function notifyTransactionSettled(txid: string, confirmed: boolean): void {
  for (const listener of settledListeners) {
    try {
      listener(txid, confirmed)
    } catch (e) {
      console.warn('[broadcast-events] settled listener failed', e)
    }
  }
}
