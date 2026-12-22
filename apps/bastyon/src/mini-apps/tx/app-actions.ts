import { onTransactionSettled } from '@/blockchain/core/transactions/broadcast-events'
import { settleAction, exportAction } from '@nextgen/pocketnet/actions/journal'
export * from '@nextgen/pocketnet/actions/journal'

/**
 * Следить за подтверждениями и сообщать приложениям. `push` — доставка
 * события открытому приложению (закрытое узнает через `getactions`).
 */
export function trackAppActions(
  push: (application: string, key: string, data: Record<string, unknown>) => void,
  currentOwner: () => string | null | undefined
): () => void {
  return onTransactionSettled((txid, confirmed) => {
    // После перезапуска подтверждение приходит раньше, чем приложение спросит
    // свои действия: поднимаем их из хранилища здесь.
    const owner = currentOwner()
    if (!owner) return
    const record = settleAction(txid, confirmed, owner)
    if (record) push(record.application, 'action', exportAction(record))
  })
}
