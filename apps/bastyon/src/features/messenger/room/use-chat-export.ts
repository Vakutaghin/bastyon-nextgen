import { preventReloadWhile } from '@/features/navigation/reload-guard'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { appToast } from '@/services/toast/app-toast'
import { openSaveSink } from '@/helpers/ipfs/ipfs-save-sinks'
import { isChannelChatId } from '@/features/messenger/lib/channels'
import { attachmentFile, exportChats, type ExportKind } from '@/features/messenger/lib/chat-export'
import { chatUserName } from '@/features/messenger/helpers'
import { useMessengerStore } from '@/features/messenger/store'

export function useChatExport(props: { roomId?: string }) {
  const { t } = useI18n()
  const store = useMessengerStore()
  const auth = useAuthStore()
  const open = ref(false)
  const busy = ref(false)
  preventReloadWhile(() => busy.value)
  const progress = ref('')
  const from = ref('')
  const to = ref('')
  const kind = ref<ExportKind>('all')
  const title = computed(() => t(props.roomId ? 'messenger.export.room' : 'messenger.export.all'))
  const dialogs = computed(() =>
    store.dialogs.filter(
      (d) => !d.invite && !isChannelChatId(d.id) && (!props.roomId || d.id === props.roomId)
    )
  )
  let generation = 0
  function close() {
    generation++
    open.value = false
  }
  onBeforeUnmount(close)
  async function run() {
    if (busy.value || !dialogs.value.length) return
    const generationAtStart = generation
    const address = auth.address
    const epoch = auth.accountEpoch
    const kindAtStart = kind.value
    const check = () => {
      if (
        generation !== generationAtStart ||
        auth.address !== address ||
        auth.accountEpoch !== epoch
      )
        throw new DOMException('Cancelled', 'AbortError')
    }
    const dateEnd = new Date(to.value + 'T00:00:00')
    dateEnd.setDate(dateEnd.getDate() + 1)
    const since = from.value ? new Date(from.value + 'T00:00:00').getTime() : -Infinity
    const until = to.value ? dateEnd.getTime() : Infinity
    if (!(since < until)) return
    const rooms = [...dialogs.value]
    busy.value = true
    progress.value = ''
    let sink: Awaited<ReturnType<typeof openSaveSink>> = null
    try {
      sink = await openSaveSink('bastyon-chats.zip')
      if (!sink) return
      check()
      const missing = await exportChats({
        dialogs: rooms,
        kind: kindAtStart,
        since,
        until,
        sink,
        check,
        history: (d) => store.exportHistory(d.id, since, until, check),
        file: (m) => attachmentFile(m, store.attachmentBlob),
        sender: (m) => chatUserName(m.senderId, store.userProfiles, m.senderName) || m.senderId,
        progress: (value) => {
          progress.value = value
        },
        unavailable: t('messenger.export.unavailable'),
      })
      check()
      await sink.close()
      check()
      if (missing) appToast.warning({ message: t('messenger.export.partial', { n: missing }) })
      else appToast.success({ message: t('messenger.export.done') })
      close()
    } catch (error) {
      await sink?.abort()
      if (
        generationAtStart === generation &&
        !(error instanceof Error && error.name === 'AbortError')
      )
        appToast.error({ message: t('messenger.export.failed'), description: progress.value })
    } finally {
      busy.value = false
    }
  }

  return { t, open, busy, progress, from, to, kind, title, dialogs, run, close }
}
