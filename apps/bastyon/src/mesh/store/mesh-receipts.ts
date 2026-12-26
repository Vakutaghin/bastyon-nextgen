import { toRaw } from 'vue'
import { useMessengerUiStore } from '@/features/messenger/store/messenger-ui-store'
import { incomingPreview, notifyIncoming, type DeliveryReceipt } from './mesh-receive'
import { stageRadio, discardRadio, loadRadio } from './radio-inbox'
import { meshAPI } from '@/db/apis/mesh-api'
import type { MeshDialogRecord, MeshMessageRecord } from '@/db/types'
import { appToast } from '@/services/toast/app-toast'
import { t } from '@/i18n'
import { radioErrorFrom } from '../radio/types'
import { rnsStored } from '../reticulum/rns-api'

export function meshReceipts(current: (d: MeshDialogRecord) => boolean) {
  type Entry = {
    dialog: MeshDialogRecord
    record: MeshMessageRecord
    receipt?: DeliveryReceipt
    slot?: string
    displayed?: boolean
    unread?: boolean
    writing?: Promise<boolean | null>
  }
  const pending = new Map<string, Entry>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let updateReported = false
  const warningKey = 'mesh-storage'
  let warning = ''
  function report() {
    let next = ''
    for (const entry of pending.values()) {
      if (!entry.slot && !entry.receipt) {
        next = 'storageRisk'
        break
      }
      next = 'storagePending'
    }
    if (warning === next) return
    warning = next
    if (!next) appToast.close(warningKey)
    else appToast.error({ key: warningKey, duration: 0, message: t('mesh.chat.' + next) })
  }
  function acknowledge(receipt?: DeliveryReceipt) {
    if (!receipt?.active()) return
    // A lost reply is safe: a replay will acknowledge the existing record again.
    void rnsStored(receipt.id).catch((error) => {
      if (!updateReported && radioErrorFrom(error).code === 'rns_update_required') {
        updateReported = true
        appToast.error({ message: t('mesh.errors.rns_update_required') })
      }
    })
  }
  function schedule() {
    if (timer || !pending.size) return
    timer = setTimeout(() => {
      timer = undefined
      for (const entry of pending.values()) void write(entry)
    }, 15000)
  }
  async function persist(entry: Entry) {
    const { dialog, record } = entry
    if (dialog.network !== 'lxmf' && !entry.slot) {
      entry.slot = await stageRadio({ dialog, record }, () => current(dialog))
    }
    if (!current(dialog)) return null
    const preview = incomingPreview(dialog, record)
    const ui = useMessengerUiStore()
    const unread =
      !!preview &&
      !ui.isChatOnScreen(dialog.id) &&
      (!entry.displayed || (!!entry.unread && dialog.unread > 0))
    const snapshot = { ...toRaw(dialog) }
    if (preview && preview.lastTs >= snapshot.lastTs) Object.assign(snapshot, preview)
    const result = await meshAPI.addMessage(record, snapshot, unread)
    if (!current(dialog)) return null
    if (result !== false && !entry.displayed) {
      if (preview && preview.lastTs >= dialog.lastTs) Object.assign(dialog, preview)
      entry.unread = unread && !ui.isChatOnScreen(dialog.id)
      if (entry.unread) dialog.unread++
      entry.displayed = true
    }
    if (result === null) {
      pending.set(record.dedupKey, entry)
      entry.writing = undefined
      report()
      schedule()
    } else {
      if (entry.slot) discardRadio(entry.slot)
      pending.delete(record.dedupKey)
      report()
      // Only the transaction that inserted the packet can issue a notification.
      if (result && unread && entry.unread && dialog.unread) notifyIncoming(dialog, record)
      if (result && unread && !entry.unread) await meshAPI.putDialog({ ...toRaw(dialog) })
      if (current(dialog)) acknowledge(entry.receipt)
    }
    return result
  }
  function write(entry: Entry) {
    if (!current(entry.dialog)) {
      pending.delete(entry.record.dedupKey)
      report()
      return
    }
    entry.writing ??= persist(entry)
    return entry.writing
  }
  return {
    async restore(
      owner: string,
      active: () => boolean,
      resolve: (d: MeshDialogRecord) => MeshDialogRecord
    ) {
      const { copies, unreadable } = await loadRadio(owner)
      if (!active()) return
      if (unreadable) appToast.error({ message: t('mesh.chat.storageUnreadable') })
      for (const copy of copies) {
        if (!active()) return
        await write({ ...copy, dialog: resolve(copy.dialog) })
      }
    },
    has: (key: string) => pending.has(key),
    async store(dialog: MeshDialogRecord, record: MeshMessageRecord, receipt?: DeliveryReceipt) {
      return await write({ dialog, record, receipt })
    },
    async repeat(dialog: MeshDialogRecord, key: string, receipt?: DeliveryReceipt) {
      const entry = pending.get(key)
      if (entry) {
        entry.receipt = receipt ?? entry.receipt
        await write(entry)
      } else if (receipt && (await meshAPI.hasIncoming(dialog, key)) && current(dialog)) {
        // A memory hit alone cannot confirm delivery after a database reset.
        acknowledge(receipt)
      }
    },
    append(id: string, list: MeshMessageRecord[]) {
      for (const entry of pending.values()) {
        if (entry.dialog.id === id && !list.some((m) => m.id === entry.record.id))
          list.push(entry.record)
      }
      return list
    },
    clear(id?: string) {
      if (!id) updateReported = false
      for (const [key, entry] of pending) if (!id || entry.dialog.id === id) pending.delete(key)
      report()
      if (!pending.size) {
        clearTimeout(timer)
        timer = undefined
      }
    },
  }
}
