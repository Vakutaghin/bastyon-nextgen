import { reserve, release } from '../wallet/inputs'

/** A stale block reference can survive a reorg. Explicit confirmations take precedence. */
export function isConfirmed(data: unknown, txid?: string): boolean {
  if (!data || typeof data !== 'object') return false
  const tx = data as Record<string, unknown>
  if (txid && tx.txid !== txid) return false
  if (tx.confirmations != null) {
    return (
      typeof tx.confirmations === 'number' &&
      Number.isSafeInteger(tx.confirmations) &&
      tx.confirmations > 0
    )
  }
  // Pocketnet also returns transactions without the Bitcoin confirmations field.
  const hash = tx.blockHash ?? tx.blockhash
  return (
    (typeof hash === 'string' && /[^0\s]/.test(hash)) ||
    (typeof tx.height === 'number' && Number.isSafeInteger(tx.height) && tx.height > 0)
  )
}

export type Stage =
  | 'preparing'
  | 'cancelled'
  | 'sending'
  | 'unknown'
  | 'waiting'
  | 'confirmed'
  | 'rejected'
export interface AppActionRecord {
  stage?: Stage
  inputs?: string[]
  fingerprint?: string
  id: string
  /** manifest.id приложения, по чьей просьбе отправлено. */
  application: string
  /** Адрес аккаунта, от чьего имени. */
  owner: string
  /** Тип транзакции (brtoffer, comment, transaction…). */
  type: string
  /** `export(true)` прежнего клиента — по нему приложение узнаёт свои действия. */
  expObject: Record<string, unknown>
  transaction: string | null
  completed: boolean
  /** Причина отказа; null — не отказано. */
  rejected: string | null
  added: number
  sent: number | null
  updated: number | null
}

const STORAGE_PREFIX = 'BST_MINIAPP_ACTIONS_'
/** Сколько держать завершённые: приложение спросит о них при следующем открытии. */
export const FINISHED_KEEP_MS = 24 * 60 * 60 * 1000
const MAX_RECORDS = 200
/** Прежний клиент давал действию 12 часов (`until`). */
const UNTIL_MS = 12 * 60 * 60 * 1000
/** Legacy expiry was not evidence of rejection. */
export const NOT_CONFIRMED = 'notconfirmed'

const byOwner = new Map<string, { raw: string | null; list: AppActionRecord[] }>()
export const pending = (r: AppActionRecord) => !r.completed && !r.rejected
// A confirmed deal decision remains a local duplicate guard even if an indexer falls behind.
const receipt = (r: AppActionRecord) =>
  r.completed &&
  r.type === 'transaction' &&
  /^Safe deal [a-f0-9]{26}$/.test(String(r.expObject?.message))
function prune(list: AppActionRecord[], keepReceipts = true) {
  const done = list
    .filter((r) => !pending(r) && Date.now() - (r.updated ?? r.added) < FINISHED_KEEP_MS)
    .slice(-MAX_RECORDS)
  return list.filter((r) => pending(r) || done.includes(r) || (keepReceipts && receipt(r)))
}

function load(owner: string, strict = false) {
  const cached = byOwner.get(owner)
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + owner)
    if (cached && cached.raw === raw) return (cached.list = prune(cached.list))
    const list: AppActionRecord[] = raw === null ? [] : JSON.parse(raw)
    if (
      !Array.isArray(list) ||
      list.some(
        (r) =>
          !r ||
          r.owner !== owner ||
          typeof r.id !== 'string' ||
          typeof r.application !== 'string' ||
          (r.inputs !== undefined && !Array.isArray(r.inputs))
      )
    )
      throw new Error('journal_storage')
    for (const old of cached?.list ?? []) release(old.id)
    for (const r of list) {
      if (r.rejected === NOT_CONFIRMED && r.transaction) {
        r.rejected = null
        r.stage = 'unknown'
      }
      if (r.stage === 'sending') r.stage = 'unknown'
      r.stage ??= r.completed ? 'confirmed' : r.rejected ? 'rejected' : 'waiting'
      if (pending(r) && r.inputs) reserve(r.id, r.inputs)
    }
    const fresh = prune(list)
    byOwner.set(owner, { raw, list: fresh })
    return fresh
  } catch {
    if (strict) throw new Error('journal_storage')
    return cached?.list ?? []
  }
}

export function saveAction(record: AppActionRecord, strict = false) {
  const { owner } = record
  const list = load(owner, strict)
  const index = list.findIndex((r) => r.id === record.id)
  if (index < 0) list.push(record)
  else if (!pending(list[index]!) && pending(record)) return list[index]!
  else list[index] = record
  const fresh = prune(list)
  try {
    const raw = JSON.stringify(fresh)
    localStorage.setItem(STORAGE_PREFIX + owner, raw)
    if (strict && localStorage.getItem(STORAGE_PREFIX + owner) !== raw)
      throw new Error('journal_storage')
    byOwner.set(owner, { raw, list: fresh })
  } catch {
    if (strict) {
      if (index < 0) list.pop()
      throw new Error('journal_storage')
    }
  }
  if (!pending(record)) release(record.id)
  else if (record.inputs) reserve(record.id, record.inputs)
  return record
}

export function pendingActions(owner: string) {
  return load(owner).filter(pending)
}
export function checkJournal(owner: string) {
  return load(owner, true)
}
export function makeId(): string {
  const s4 = () =>
    Math.floor((1 + Math.random()) * 0x10000)
      .toString(16)
      .substring(1)
  return `${s4()}${s4()}-${s4()}-${s4()}-${s4()}-${s4()}${s4()}${s4()}`
}

/** Записать отправленную транзакцию как действие приложения. */
export function recordSentAction(input: {
  application: string
  owner: string
  type: string
  expObject: Record<string, unknown>
  transaction: string
}): AppActionRecord {
  const now = Date.now()
  const record: AppActionRecord = {
    id: makeId(),
    stage: 'waiting',
    application: input.application,
    owner: input.owner,
    type: input.type,
    expObject: input.expObject,
    transaction: input.transaction,
    completed: false,
    rejected: null,
    added: now,
    sent: now,
    updated: null,
  }
  return saveAction(record)
}

/** Действия приложения у аккаунта, старые — первыми. */
export function appActions(owner: string, application: string): AppActionRecord[] {
  return prune(load(owner), false).filter((r) => r.application === application)
}

export function appAction(owner: string, application: string, id: string): AppActionRecord | null {
  return load(owner).find((r) => r.application === application && r.id === id) ?? null
}

const iso = (ms: number | null): string | null => (ms ? new Date(ms).toISOString() : null)

/**
 * Объект действия в форме `action.export()` прежнего клиента — его ждут SDK
 * (`actionHelper` ставит `relay`/`temp` по `transaction`, `completed`,
 * `rejected`) и сами приложения.
 */
export function exportAction(r: AppActionRecord): Record<string, unknown> {
  return {
    id: r.id,
    stage: r.stage,
    priority: 3,
    added: iso(r.added),
    until: iso(r.added + UNTIL_MS),
    sent: iso(r.sent),
    sending: null,
    ttxid: null,
    checkedUntil: null,
    checkConfirmationUntil: null,
    inputs: [],
    outputs: [],
    attempts: 1,
    transaction: r.transaction,
    settings: { application: r.application },
    rejectWait: null,
    rejected: r.rejected,
    completed: r.completed,
    tryingsend: null,
    updated: iso(r.updated),
    keep: false,
    expObject: r.expObject,
  }
}

export function settleAction(
  txid: string,
  confirmed: boolean,
  scope?: string
): AppActionRecord | null {
  for (const owner of scope ? [scope] : byOwner.keys()) {
    const record = load(owner).find((r) => r.transaction === txid && pending(r))
    if (!record) continue
    record.completed = confirmed
    record.stage = confirmed ? 'confirmed' : 'unknown'
    record.updated = Date.now()
    return saveAction(record)
  }
  return null
}
export function _resetAppActionsForTests() {
  for (const { list } of byOwner.values()) for (const r of list) release(r.id)
  byOwner.clear()
}
