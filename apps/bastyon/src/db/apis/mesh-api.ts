import { removeRegion } from '@/mesh/map/storage'
import { attachmentsLabel } from '@/mesh/store/mesh-records'
import { readMeshDialogs } from './lxmf-history'
import { sha256 } from '@noble/hashes/sha2'
import { toHex, utf8 } from '@/mesh/bytes'
import Dexie from 'dexie'
import { db, withDb } from '../database'
import type { MeshDialogRecord, MeshMessageRecord } from '../types'

/**
 * Переписка в mesh-сетях (src/mesh). Радио историю не хранит: забранное
 * приложением сообщение из его памяти удаляется, поэтому единственная копия —
 * здесь. Все записи привязаны к аккаунту Bastyon (Р5).
 *
 * При сбое записи возвращаем null. Повтор и временная копия входящих
 * находятся в mesh-receipts и radio-inbox.
 */

/** Сколько последних сообщений поднимать при открытии диалога. */
export const MESH_HISTORY_LIMIT = 500

// В отличие от ключа LXMF одна пара радио может принадлежать сразу
// нескольким аккаунтам. В UI id по-прежнему описывает маршрут, в базе
// ключ строки включает и владельца. Старые строки читаем до первой записи.
function storageId(account: string, id: string): string {
  return id.startsWith('mesh:lx:') ? id : account + '|' + id
}

// MeshCore keys include the plaintext. Keep only a digest for repeat packets.
function receiptKey(account: string, storedKey: string) {
  return 'removed:' + toHex(sha256(utf8(JSON.stringify([account, storedKey]))))
}

async function removeOwnedRow(account: string, id: string): Promise<void> {
  if ((await db.meshDialogs.get(id))?.account === account) await db.meshDialogs.delete(id)
}

export const meshAPI = {
  async hasIncoming(dialog: MeshDialogRecord, dedupKey: string): Promise<boolean> {
    return withDb(false, async () => {
      const key = storageId(dialog.account, dedupKey)
      const row =
        (await db.meshMessages.get({ dedupKey: key })) ??
        (await db.meshMessages.get({ dedupKey: receiptKey(dialog.account, key) }))
      return row?.account === dialog.account && row.dialogId === dialog.id && !row.mine
    })
  },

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
        .filter(
          (m) =>
            !m.locallyDeleted &&
            m.account === account &&
            (!before || m.ts < before.ts || m.id < before.id)
        )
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
    // Dexie wraps each callbacks. A throw in that callback alone may leave
    // the cursor running and resolve the export with the complete history.
    let cancelled: { reason: unknown } | undefined
    check?.()
    await db.meshMessages
      .where('[dialogId+ts]')
      .between([dialogId, since], [dialogId, until])
      .until(() => !!cancelled)
      .each((m) => {
        if (m.locallyDeleted || m.account !== account) return
        result.push(m)
        if (result.length % MESH_HISTORY_LIMIT === 0) {
          try {
            check?.()
          } catch (reason) {
            cancelled = { reason }
          }
        }
      })
    if (cancelled) throw cancelled.reason
    check?.()
    return result
  },

  /**
   * Сохранить сообщение. `false` — такое уже есть (тот же `dedupKey`): повтор
   * ЛС, который радио прислало ещё раз.
   */
  async addMessage(
    message: MeshMessageRecord,
    dialog?: MeshDialogRecord,
    unread = false
  ): Promise<boolean | null> {
    // null means storage failure. A duplicate is already durable.
    return withDb<boolean | null>(null, async () => {
      try {
        const { dedupKey, account } = message
        const key = storageId(account, dedupKey)
        if (!message.mine && key !== dedupKey) {
          const legacy = await db.meshMessages.get({ dedupKey })
          if (legacy?.account === account && legacy.dialogId === message.dialogId && !legacy.mine)
            return false
        }
        return await db.transaction('rw', db.meshMessages, db.meshDialogs, async () => {
          if (!message.mine && (await db.meshMessages.get({ dedupKey: receiptKey(account, key) })))
            return false
          await db.meshMessages.add({ ...message, dedupKey: key })
          if (dialog) {
            const id = storageId(account, dialog.id)
            // The preview and unread counter must survive a crash before rns_stored.
            let previous = await db.meshDialogs.get(id)
            if (id !== dialog.id) {
              const legacy = await db.meshDialogs.get(dialog.id)
              if (legacy?.account === account) {
                previous ??= legacy
                await db.meshDialogs.delete(dialog.id)
              }
            }
            if (previous && previous.account !== account) throw new Error('Mesh owner changed')
            const latest = previous && previous.lastTs > dialog.lastTs ? previous : dialog
            await db.meshDialogs.put({
              ...latest,
              id,
              unread: (previous?.unread ?? 0) + Number(unread),
            })
          }
          return true
        })
      } catch (e) {
        if ((e as { name?: string })?.name === 'ConstraintError') {
          // An id collision alone does not establish durable delivery.
          const existing = await db.meshMessages.get({
            dedupKey: storageId(message.account, message.dedupKey),
          })
          return existing?.account === message.account &&
            existing.dialogId === message.dialogId &&
            existing.mine === message.mine
            ? false
            : null
        }
        if ((e as { name?: string })?.name === 'QuotaExceededError') return null
        throw e
      }
    })
  },

  async deleteMessage(dialog: MeshDialogRecord, record: MeshMessageRecord) {
    const { account, id } = dialog
    return db.transaction('rw', db.meshMessages, db.meshDialogs, async () => {
      const row = await db.meshMessages.get(record.id)
      if (row && (row.account !== account || row.dialogId !== id || row.mine !== record.mine))
        throw new Error('Mesh message owner changed')
      const key = storageId(account, id)
      const saved = (await db.meshDialogs.get(key)) ?? (await db.meshDialogs.get(id))
      if (!saved || saved.account !== account || (!row && !record.mine))
        throw new Error('Mesh history unavailable')
      if (row?.mine) await db.meshMessages.delete(row.id)
      else if (row && !row.locallyDeleted) {
        const stored =
          key === id || row.dedupKey.startsWith(account + '|')
            ? row.dedupKey
            : storageId(account, row.dedupKey)
        await db.meshMessages.put({
          id: row.id,
          dialogId: id,
          account,
          ts: row.ts,
          mine: false,
          senderId: '',
          senderName: null,
          senderTs: 0,
          status: 'received',
          text: '',
          locallyDeleted: true,
          dedupKey: receiptKey(account, stored),
        })
      }
      const last = await db.meshMessages
        .where('[dialogId+ts]')
        .between([id, Dexie.minKey], [id, Dexie.maxKey])
        .reverse()
        .filter(
          (m) =>
            m.account === account &&
            !m.locallyDeleted &&
            m.reactionTo === undefined &&
            m.lxmfRelation?.kind !== 'reaction'
        )
        .first()
      // A new packet can arrive while the confirmation dialog is open.
      // Only decrement if the removed incoming packet is in the unread tail.
      let unread = saved.unread
      if (
        unread > 0 &&
        row &&
        !row.mine &&
        !row.locallyDeleted &&
        row.reactionTo === undefined &&
        row.lxmfRelation?.kind !== 'reaction'
      ) {
        const newer = await db.meshMessages
          .where('[dialogId+ts]')
          .between([id, row.ts], [id, Dexie.maxKey])
          .filter(
            (m) =>
              m.account === account &&
              !m.mine &&
              !m.locallyDeleted &&
              m.reactionTo === undefined &&
              m.lxmfRelation?.kind !== 'reaction' &&
              (m.ts > row.ts || m.id > row.id)
          )
          .limit(unread)
          .count()
        if (newer < unread) unread--
      }
      const preview = {
        lastTs: last?.ts ?? 0,
        lastMine: last?.mine ?? false,
        lastText: last
          ? (dialog.kind !== 'direct' && !last.mine && last.senderName
              ? last.senderName + ': '
              : '') + (last.text || attachmentsLabel(last.attachments))
          : '',
        unread,
      }
      await db.meshDialogs.update(saved.id, preview)
      return preview
    })
  },

  async updateMessage(id: string, patch: Partial<MeshMessageRecord>): Promise<void> {
    await withDb(undefined, () => db.meshMessages.update(id, patch).then(() => undefined))
  },

  /** Всё аккаунта: при выходе и удалении аккаунта. */
  async purgeAccount(account: string): Promise<void> {
    if (!account) return
    await removeRegion(account).catch(() => {})
    await withDb(undefined, () =>
      db.transaction('rw', db.meshDialogs, db.meshMessages, async () => {
        await db.meshMessages.where('account').equals(account).delete()
        await db.meshDialogs.where('account').equals(account).delete()
      })
    )
  },
}
