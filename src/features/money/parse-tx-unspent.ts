// Чистый парсер ответа txunspent: сумма всех UTXO в САТОШИ. Нода отдаёт
// `amount` в PKOIN (дробное) и `amountSat`; берём amountSat, иначе округляем
// amount × 1e8. Ответ бывает либо {result,data:[...]}, либо голым массивом.
// Единая шкала с `getuserprofile.balance` (сатоши), из которой берётся баланс
// основного кошелька (аудит V5: раньше PKOIN складывались с сатоши).
import { toSatoshis } from '@/blockchain/constants/transactions'

// Только корректный пустой список означает нулевой баланс.
export function parseTxUnspentResponse(res: unknown): number | null {
  if (!res || typeof res !== 'object') return null
  const list = Array.isArray(res)
    ? res
    : 'data' in res && (!('result' in res) || res.result === 'success')
      ? res.data
      : null
  if (!Array.isArray(list)) return null
  let sum = 0
  for (const output of list) {
    const amount =
      output?.amountSat ?? (typeof output?.amount === 'number' ? toSatoshis(output.amount) : null)
    if (!Number.isSafeInteger(amount) || amount < 0) return null
    sum += amount
    if (!Number.isSafeInteger(sum)) return null
  }
  return sum
}
