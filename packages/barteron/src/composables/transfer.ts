import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import {
  exportTransfer,
  importTransfer,
  MAX_BYTES,
  parseTransfer,
  type Transfer,
} from '../lib/transfer'
import { useSessionStore } from '../stores/session'

export function useTransfer() {
  const session = useSessionStore()
  const text = ref('')
  const preview = shallowRef<Transfer>()
  const exporting = ref(false)
  const message = ref('')
  const busy = ref(false)
  let revision = 0
  function reset() {
    revision++
    preview.value = undefined
    exporting.value = false
    text.value = ''
    message.value = ''
    busy.value = false
  }
  watch(() => session.address, reset, { flush: 'sync' })
  onBeforeUnmount(reset)
  function prepare() {
    reset()
    if (!session.address) return
    try {
      preview.value = exportTransfer(session.address)
      exporting.value = true
      if (!count(preview.value)) message.value = 'transfer.empty'
    } catch {
      message.value = 'transfer.unavailable'
    }
  }
  function count(data: Transfer) {
    return data.favorites.length + data.deals.length + data.drafts.length
  }
  async function inspect(file?: File) {
    const pasted = text.value
    reset()
    const visit = revision
    if (!session.address) return
    try {
      if (file && file.size > MAX_BYTES) throw new Error('size')
      const raw = file ? await file.text() : pasted
      if (visit !== revision) return
      preview.value = parseTransfer(raw, session.address)
      if (!count(preview.value)) message.value = 'transfer.empty'
    } catch {
      if (visit === revision) message.value = 'transfer.invalid'
    }
  }
  function select(event: Event) {
    const input = event.target as HTMLInputElement
    if (input.files?.[0]) void inspect(input.files[0])
    input.value = ''
  }
  async function confirm() {
    if (busy.value || !preview.value) return
    const visit = revision
    busy.value = true
    try {
      if (exporting.value) {
        text.value = JSON.stringify(preview.value)
        if (window.self !== window.top) return
        const link = document.createElement('a')
        link.href = URL.createObjectURL(new Blob([text.value], { type: 'application/json' }))
        link.download = 'barteron.json'
        try {
          link.click()
        } finally {
          setTimeout(() => URL.revokeObjectURL(link.href), 1000)
        }
      } else {
        await importTransfer(preview.value, () => (visit === revision ? session.address : null))
        if (visit === revision) {
          reset()
          message.value = 'transfer.done'
        }
      }
    } catch {
      if (visit === revision) message.value = 'transfer.failed'
    } finally {
      if (visit === revision) busy.value = false
    }
  }
  return {
    session,
    text,
    preview,
    exporting,
    message,
    busy,
    reset,
    prepare,
    inspect,
    select,
    confirm,
    count,
  }
}
