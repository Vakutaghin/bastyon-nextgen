/**
 * HostContext methods: транзакции по просьбе мини-приложений и их действия
 * (`getactions` / `getaction`).
 */

import type { HostContext } from '../host-context'
import type { LegacyTxObject } from '@nextgen/pocketnet/actions/objects'
import {
  appAction,
  appActions,
  exportAction,
  settleAction,
  type AppActionRecord,
} from '../../tx/app-actions'

export type AppTxMethods = Pick<
  HostContext,
  'getAppActions' | 'getAppAction' | 'sendAppTransaction'
>

export interface AppTxDeps {
  getUserAddress: () => string | null
  send: (
    obj: LegacyTxObject,
    pending: { title: string },
    application: string,
    signal?: AbortSignal
  ) => Promise<AppActionRecord>
  /** Txid ещё ждёт блока в «песочных часах». */
  isStillPending: (txid: string) => boolean
  /** Транзакция в блоке — по ответу ноды. */
  isConfirmedOnNode: (txid: string) => Promise<boolean>
}

/** Через час запросить свежий статус даже при открытых часах. */
const PENDING_DEADLINE_MS = 60 * 60 * 1000

export function createAppTxMethods(deps: AppTxDeps): AppTxMethods {
  /**
   * Ожидающие действия, о которых «песочные часы» уже забыли (подтверждение
   * пришло, пока отслеживание не работало), сверяем с нодой.
   */
  const reconcile = async (records: AppActionRecord[]): Promise<void> => {
    const now = Date.now()
    const stale = records.filter(
      (r) =>
        r.transaction &&
        !r.completed &&
        !r.rejected &&
        (!deps.isStillPending(r.transaction) || now - r.added > PENDING_DEADLINE_MS)
    )
    for (const r of stale.slice(0, 10)) {
      const txid = r.transaction as string
      const confirmed = await deps.isConfirmedOnNode(txid).catch(() => false)
      if (confirmed) settleAction(txid, true, r.owner)
    }
  }

  return {
    getAppActions: async (appId) => {
      const owner = deps.getUserAddress()
      if (!owner) return []
      await reconcile(appActions(owner, appId))
      return deps.getUserAddress() === owner ? appActions(owner, appId).map(exportAction) : []
    },

    getAppAction: async (appId, id) => {
      const owner = deps.getUserAddress()
      if (!owner || !id) return null
      const record = appAction(owner, appId, id)
      if (!record) return null
      await reconcile([record])
      return deps.getUserAddress() === owner ? exportAction(record) : null
    },

    sendAppTransaction: async (appId, appName, obj, signal) => {
      const owner = deps.getUserAddress()
      if (!owner) throw new Error('required_authorization')
      const record = await deps.send(obj, { title: appName }, appId, signal)
      if (deps.getUserAddress() !== owner || record.owner !== owner)
        throw new Error('required_authorization')
      return exportAction(record)
    },
  }
}
