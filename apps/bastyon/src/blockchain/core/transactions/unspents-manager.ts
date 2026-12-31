/**
 * Модуль для работы с unspents (UTXO)
 */

import { rpcEndpoints, isOfflineError, isOfflineNow } from '@nextgen/pocketnet/network'
import { finalReadFailure } from '@/helpers/api/read-budget'
import { readSignal } from '@/helpers/api/direct-nodes/connection-state'
import { rpcCall } from '@/helpers/api/request'
import type { UTXO } from '@/composables/use-wallet-queries'
import { onInputsLocked } from '@nextgen/pocketnet/wallet/inputs'
export {
  filterAvailableUnspents,
  lockUTXOs,
  unlockUTXOs,
  selectAndLockUnspents,
  selectBestUnspents,
} from '@nextgen/pocketnet/wallet/inputs'
onInputsLocked(() => feeLists.clear())

/**
 * Получает unspents для указанного адреса
 * @param address - Адрес кошелька
 * @param minConf - Минимальное количество подтверждений (по умолчанию 1)
 * @param maxConf - Максимальное количество подтверждений (по умолчанию 9999999)
 * @returns Promise с массивом unspents
 */
export async function getUnspents(
  address: string,
  minConf: number = 1,
  maxConf: number = 9999999,
  server?: { host: string; port: number }
): Promise<UTXO[]> {
  // rpcCall unwraps the { result, data } envelope and throws on error
  return await rpcCall<UTXO[]>(
    {
      method: rpcEndpoints.txUnspent,
      parameters: [[address], minConf, maxConf],
      options: { auth: false },
    },
    server
  )
}

// ── Монеты на комиссию заранее ──
// txunspent у активных авторов идёт 2–9 с (нода думает до 6 с; замер 11.11),
// и по «Опубликовать» человек ждал этот запрос, а при сбое сети пост не уходил
// вовсе — «с третьего раза». Как в старом клиенте, список берётся заранее
// (окно загрузки ролика, редактор поста) и переиспользуется, пока свежий.
// Свои траты сбрасывают его (lockUTXOs); монет в нём не хватило — вызывающий
// спрашивает заново (`fresh`). Монеты, потраченные с другого устройства,
// нода отвергнет («подождите предыдущую транзакцию»), а повтор возьмёт свежий
// список: лок при подборе его уже сбросил.

/** Сколько запомненный список монет годится для подбора. */
export const FEE_UNSPENTS_FRESH_MS = 10 * 60_000
/** Пауза перед повтором упавшего запроса монет. */
const FEE_UNSPENTS_RETRY_MS = 1_000

interface FeeList {
  network: AbortSignal
  at: number
  promise: Promise<UTXO[]>
}
const feeLists = new Map<string, FeeList>()

/** Подтверждённые монеты адреса; упал не из-за отсутствия сети — ещё раз. */
async function loadWithRetry(address: string): Promise<UTXO[]> {
  try {
    return await getUnspents(address, 1, 9999999)
  } catch (error) {
    if (
      finalReadFailure(error) ||
      (error as Error)?.name === 'AbortError' ||
      isOfflineError(error) ||
      isOfflineNow()
    )
      throw error
    await new Promise((resolve) => setTimeout(resolve, FEE_UNSPENTS_RETRY_MS))
    return getUnspents(address, 1, 9999999)
  }
}

function startLoad(address: string): Promise<UTXO[]> {
  const entry: FeeList = { network: readSignal(), at: Date.now(), promise: loadWithRetry(address) }
  feeLists.set(address, entry)
  entry.promise.catch(() => {
    if (feeLists.get(address) === entry) feeLists.delete(address)
  })
  return entry.promise
}

function freshList(address: string): FeeList | null {
  const entry = feeLists.get(address)
  return entry && !entry.network.aborted && Date.now() - entry.at < FEE_UNSPENTS_FRESH_MS
    ? entry
    : null
}

/** Запросить монеты адреса заранее — в фоне, ошибки молчат. */
export function prefetchFeeUnspents(address: string | null | undefined): void {
  if (!address || isOfflineNow() || freshList(address)) return
  startLoad(address).catch(() => {})
}

/**
 * Подтверждённые монеты адреса для подбора под комиссию: запомненные, если
 * свежие (и идущий запрос, если он уже начат), иначе — новый запрос с одним
 * повтором. `fresh` — только новый запрос.
 */
export async function feeUnspents(
  address: string,
  options: { fresh?: boolean } = {}
): Promise<UTXO[]> {
  const entry = options.fresh ? null : freshList(address)
  if (entry) {
    try {
      return await entry.promise
    } catch (error) {
      if (finalReadFailure(error) || (error as Error)?.name === 'AbortError') throw error
      // Заранее не вышло — спрашиваем сейчас.
    }
  }
  return startLoad(address)
}

/** Для тестов. */
export function forgetFeeUnspentsForTests(): void {
  feeLists.clear()
}
