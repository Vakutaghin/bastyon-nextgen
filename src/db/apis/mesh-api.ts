import { readMeshDialogs } from './lxmf-history'
import Dexie from 'dexie'
import { db, withDb } from '../database'
import type { MeshDialogRecord, MeshMessageRecord } from '../types'

/**
 * Переписка в mesh-сетях (src/mesh). Радио историю не хранит: забранное
 * приложением сообщение из его памяти удаляется, поэтому единственная копия —
 * здесь. Все записи привязаны к аккаунту Bastyon (Р5).
 *
 * Недоступная база (S61) не роняет чат: чтение отдаёт пусто, запись молча
 * пропускается — переписка тогда живёт до перезапуска.
 */

/** Сколько последних сообщений поднимать при открытии диалога. */
export const MESH_HISTORY_LIMIT = 500

// В отличие от ключа LXMF одна пара радио может принадлежать сразу
// нескольким аккаунтам. В UI id по-прежнему описывает маршрут, в базе
// ключ строки включает и владельца. Старые строки читаем до первой записи.
function storageId(account: string, id: string): string {
  return id.startsWith('mesh:lx:') ? id : account + '|' + id
}

async function removeOwnedRow(account: string, id: string): Promise<void> {
  if ((await db.meshDialogs.get(id))?.account === account) await db.meshDialogs.delete(id)
}

export const meshAPI = {
  async dialogs(account: string): Promise<MeshDialogRecord[]> {
    if (!account) return []
    const list = await withDb([], () => readMeshDialogs(account))
    const prefix = account + '|'
    return list.map((d) => (d.id.startsWith(prefix) ? { ...d, id: d.id.slice(prefix.length) } : d))
  },

  async putDialog(dialog: MeshDialogRecord): Promise<void> {
    const id = storageId(dialog.account, dialog.id)
    await withDb(undefined, () =>
      db
        .transaction('rw', db.meshDialogs, async () => {
          if (id !== dialog.id) await removeOwnedRow(dialog.account, dialog.id)
          await db.meshDialogs.put({ ...dialog, id })
        })
        .catch((e) => {
          // Quota can recover in this session. Do not disable all IndexedDB.
          if (e?.name !== 'QuotaExceededError') throw e
        })
    )
  },

  /** Диалог вместе с его сообщениями. */
  async deleteDialog(account: string, id: string): Promise<void> {
    await withDb(undefined, () =>
      db.transaction('rw', db.meshDialogs, db.meshMessages, async () => {
        await db.meshMessages
          .where('[dialogId+ts]')
          .between([id, Dexie.minKey], [id, Dexie.maxKey])
          .filter((m) => m.account === account)
          .delete()
        await removeOwnedRow(account, id)
        const key = storageId(account, id)
        if (key !== id) await db.meshDialogs.delete(key)
      })
    )
  },

  /** Последние `limit` сообщений диалога по порядку (старые сверху). */
  async messages(
    account: string,
    dialogId: string,
    limit = MESH_HISTORY_LIMIT,
    before?: Pick<MeshMessageRecord, 'ts' | 'id'>
  ): Promise<MeshMessageRecord[]> {
    const newestFirst = await withDb([], () =>
      db.meshMessages
        .where('[dialogId+ts]')
        .between([dialogId, Dexie.minKey], [dialogId, before?.ts ?? Dexie.maxKey], true, true)
        .reverse()
        .filter((m) => m.account === account && (!before || m.ts < before.ts || m.id < before.id))
        .limit(limit)
        .toArray()
    )
    return newestFirst.reverse()
  },

  // One cursor keeps a stable snapshot when messages arrive during export.
  // Yield cancellation checks in batches, including timestamp ties.
  async exportRange(
    account: string,
    dialogId: string,
    since = 0,
    until = Number.MAX_SAFE_INTEGER,
    check?: () => void
  ) {
    const result: MeshMessageRecord[] = []
    check?.()
    await db.meshMessages
      .where('[dialogId+ts]')
      .between([dialogId, since], [dialogId, until])
      .each((m) => {
        if (m.account !== account) return
        result.push(m)
        if (result.length % MESH_HISTORY_LIMIT === 0) check?.()
      })
    check?.()
    return result
  },

  /**
   * Сохранить сообщение. `false` — такое уже есть (тот же `dedupKey`): повтор
   * ЛС, который радио прислало ещё раз.
   */
  async addMessage(message: MeshMessageRecord, dialog?: MeshDialogRecord): Promise<boolean | null> {
    // null means storage failure. A duplicate is already durable.
    return withDb<boolean | null>(null, async () => {
      try {
        const { dedupKey, account } = message
        const key = storageId(account, dedupKey)
        if (!message.mine && key !== dedupKey) {
          const legacy = await db.meshMessages.get({ dedupKey })
          if (legacy?.account === account) return false
        }
        await db.transaction('rw', db.meshMessages, db.meshDialogs, async () => {
          await db.meshMessages.add({ ...message, dedupKey: key })
          if (dialog) {
            const id = storageId(account, dialog.id)
            if (!(await db.meshDialogs.get(id))) await db.meshDialogs.put({ ...dialog, id })
          }
        })
        return true
      } catch (e) {
        if ((e as { name?: string })?.name === 'ConstraintError') return false
        if ((e as { name?: string })?.name === 'QuotaExceededError') return null
        throw e
      }
    })
  },

  async updateMessage(id: string, patch: Partial<MeshMessageRecord>): Promise<void> {
    await withDb(undefined, () => db.meshMessages.update(id, patch).then(() => undefined))
  },

  /** Всё аккаунта: при выходе и удалении аккаунта. */
  async purgeAccount(account: string): Promise<void> {
    if (!account) return
    await withDb(undefined, () =>
      db.transaction('rw', db.meshDialogs, db.meshMessages, async () => {
        await db.meshMessages.where('account').equals(account).delete()
        await db.meshDialogs.where('account').equals(account).delete()
      })
    )
  },
}
