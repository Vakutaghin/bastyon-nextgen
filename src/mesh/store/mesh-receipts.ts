import { toRaw } from 'vue'
import { meshAPI } from '@/db/apis/mesh-api'
import type { MeshDialogRecord, MeshMessageRecord } from '@/db/types'
import { appToast } from '@/services/toast/app-toast'
import { t } from '@/i18n'
import { rnsStored } from '../reticulum/rns-api'

export function meshReceipts(current: (d: MeshDialogRecord) => boolean) {
  type Entry = {
    dialog: MeshDialogRecord
    record: MeshMessageRecord
    receipt?: string
    writing?: Promise<boolean | null>
  }
  const pending = new Map<string, Entry>()
  let timer: ReturnType<typeof setTimeout> | undefined
  function acknowledge(receipt?: string) {
    if (receipt) void rnsStored(receipt).catch(() => {})
  }
  function schedule() {
    if (timer || !pending.size) return
    timer = setTimeout(() => {
      timer = undefined
      for (const entry of pending.values()) void write(entry)
    }, 15000)
  }
  function write(entry: Entry) {
    const { record, dialog } = entry
    if (!current(dialog)) {
      pending.delete(record.dedupKey)
      return
    }
    entry.writing ??= meshAPI.addMessage(record, toRaw(dialog)).then((result) => {
      if (!current(dialog)) return null
      if (result === null) {
        if (!pending.size) appToast.error({ message: t('mesh.chat.storagePending') })
        pending.set(record.dedupKey, entry)
        entry.writing = undefined
        schedule()
      } else {
        if (pending.delete(record.dedupKey)) void meshAPI.putDialog({ ...toRaw(dialog) })
        acknowledge(entry.receipt)
      }
      return result
    })
    return entry.writing
  }
  return {
    has: (key: string) => pending.has(key),
    async store(dialog: MeshDialogRecord, record: MeshMessageRecord, receipt?: string) {
      return await write({ dialog, record, receipt })
    },
    async repeat(key: string, receipt?: string) {
      const entry = pending.get(key)
      if (entry) {
        entry.receipt = receipt ?? entry.receipt
        await write(entry)
      } else acknowledge(receipt)
    },
    append(id: string, list: MeshMessageRecord[]) {
      for (const entry of pending.values()) {
        if (entry.dialog.id === id && !list.some((m) => m.id === entry.record.id))
          list.push(entry.record)
      }
      return list
    },
    clear(id?: string) {
      for (const [key, entry] of pending) if (!id || entry.dialog.id === id) pending.delete(key)
      if (!pending.size) {
        clearTimeout(timer)
        timer = undefined
      }
    },
  }
}
